using System.Text;
using System.Text.Json;
using System.Net;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.AspNetCore.Connections;
using System.Threading.Channels;

Console.InputEncoding = new UTF8Encoding(false);
Console.OutputEncoding = new UTF8Encoding(false);
// Node rename replaces an existing destination. File.Move rejects collisions
// even if another process created the destination after the catalog lookup.
if(args is ["--rename-box", var source, var target]){
    if(!Path.IsPathFullyQualified(source) || !Path.IsPathFullyQualified(target) ||
       Path.GetDirectoryName(source)!=Path.GetDirectoryName(target) ||
       !source.EndsWith(".kiponema",StringComparison.OrdinalIgnoreCase) ||
       !target.EndsWith(".kiponema",StringComparison.OrdinalIgnoreCase)) {
        Environment.ExitCode=2;
        return;
    }
    try { File.Move(source,target,overwrite:false); }
    catch(IOException) { Environment.ExitCode=File.Exists(target)?3:4; }
    catch(UnauthorizedAccessException) { Environment.ExitCode=4; }
    return;
}
var root = Directory.GetCurrentDirectory();
var builder = WebApplication.CreateBuilder(Array.Empty<string>());
builder.Logging.ClearProviders();
var port = int.Parse(args[0]);
builder.WebHost.ConfigureKestrel(k => {
    k.Listen(IPAddress.Loopback, port);
    k.Limits.MaxRequestBodySize = 25 * 1024 * 1024;
    k.AddServerHeader = false;
});
var app = builder.Build();
var mime = new FileExtensionContentTypeProvider();
mime.Mappings[".wasm"] = "application/wasm";
var types = new HashSet<string>{".js",".css",".html",".png",".webp",".jpg",".ttf",".woff2",".svg",".wasm"};
var replies = Channel.CreateBounded<string>(2);
var gate = new SemaphoreSlim(1);
app.Run(async ctx => {
    var req = ctx.Request;
    var res = ctx.Response;
    var host = "127.0.0.1:"+ctx.Connection.LocalPort;
    var origin = "http://"+host;
    res.Headers.ContentSecurityPolicy="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'";
    res.Headers["Cross-Origin-Resource-Policy"]="same-origin";
    res.Headers.XContentTypeOptions="nosniff";
    res.Headers.CacheControl="no-store";
    var site=req.Headers["Sec-Fetch-Site"];
    if(req.Host.Value!=host || site=="cross-site" || site=="same-site" ||
       (req.Headers.ContainsKey("Origin") && req.Headers.Origin!=origin)){
        res.StatusCode=403;return;
    }
    var path = req.Path.Value??"/";
    if((path=="/"||path=="/app.html")&&req.Query.ContainsKey("box")){
        res.Redirect("/");return;
    }
    if(path=="/health"){await res.WriteAsync("kiponema-community-v1");return;}
    if(path=="/api/map"){
        string? body=null;
        if(req.Method=="POST"){
            if(req.Headers.Origin!=origin || !string.Equals(req.ContentType,"application/json",StringComparison.OrdinalIgnoreCase)){
                res.StatusCode=403;return;
            }
            using var reader=new StreamReader(req.Body,Encoding.UTF8);
            body=await reader.ReadToEndAsync(ctx.RequestAborted);
        } else if(req.Method!="GET"){res.StatusCode=405;return;}
        // One exchange at a time. Finish reading both lines even if the browser disconnects.
        await gate.WaitAsync(ctx.RequestAborted);
        string payload;
        try {
            var request=new {body,legacy=req.Query["box"].FirstOrDefault(),tag=req.Headers.IfNoneMatch.ToString()};
            await Console.Out.WriteLineAsync(JsonSerializer.Serialize(request));
            using var meta=JsonDocument.Parse(await replies.Reader.ReadAsync());
            payload=await replies.Reader.ReadAsync();
            res.StatusCode=meta.RootElement.GetProperty("status").GetInt32();
            if(meta.RootElement.TryGetProperty("tag",out var tag))res.Headers.ETag=tag.GetString();
        } finally {gate.Release();}
        if(res.StatusCode!=304){
            res.ContentType=res.StatusCode==200?"application/json; charset=utf-8":"text/plain; charset=utf-8";
            await res.WriteAsync(payload);
        }
        return;
    }
    if(req.Method!="GET"&&req.Method!="HEAD"){res.StatusCode=405;return;}
    if(path=="/")path="/app.html";
    if(!System.Text.RegularExpressions.Regex.IsMatch(path,@"^/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_.-]+$")||
       !types.Contains(Path.GetExtension(path))||!mime.TryGetContentType(path,out var content)){
        res.StatusCode=404;return;
    }
    var f=new FileInfo(Path.Combine(root,path.StartsWith("/Eva/")?"":"garden",path[1..]));
    if(!f.Exists){res.StatusCode=404;return;}
    var etag="\""+f.LastWriteTimeUtc.Ticks+"-"+f.Length+"\"";
    res.Headers.ETag=etag;
    res.Headers.CacheControl="no-cache";
    if(req.Headers.IfNoneMatch==etag){res.StatusCode=304;return;}
    res.ContentType=content;
    res.ContentLength=f.Length;
    if(req.Method=="GET")await res.SendFileAsync(f.FullName);
});
try{await app.StartAsync();}
catch(IOException ex) when(ex.InnerException is AddressInUseException){
    Console.WriteLine("{\"error\":\"EADDRINUSE\"}");return;
}
Console.WriteLine(JsonSerializer.Serialize(new {port=new Uri(app.Urls.Single()).Port}));
using var input=new StreamReader(Console.OpenStandardInput(),Encoding.UTF8);
_ = Task.Run(async ()=>{
    try{
        while(await input.ReadLineAsync() is string line)await replies.Writer.WriteAsync(line);
    }finally{
        replies.Writer.TryComplete();
        app.Lifetime.StopApplication();
    }
});
await app.WaitForShutdownAsync();
