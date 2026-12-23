// Packed [x,y,radius,group,rank] rows, followed by hubs, then edge index pairs.
constexpr int Max=8192, MaxPairs=65536;
struct Point { double x,y,r,group,rank; };
static Point rows[Max];
static int pairs[MaxPairs*2],head[Max],dest[MaxPairs*2],nextEdge[MaxPairs*2];
static int first[65536],nextPoint[Max];
extern "C" Point* points(){return rows;}
extern "C" int* edges(){return pairs;}
inline double length(double x,double y){return __builtin_sqrt(x*x+y*y);}
inline double clamp(double v,double a,double b){return v<a?a:v>b?b:v;}
static double cost(int i,Point pos,int except,int n){
 auto p=rows[i];
 double sum=0;
 for(int k=head[i];k>=0;k=nextEdge[k]){
  if(dest[k]==except)continue;
  auto q=rows[dest[k]];
  sum+=length(q.x-pos.x,q.y-pos.y)*(q.group==p.group?1:.47);
 }
 if(p.rank<4){
  auto hub=rows[n+int(p.group)];
  sum+=.42*length(pos.x-hub.x,pos.y-hub.y);
 }
 return sum;
}
extern "C" void layout(int n,int hubs,int links,double w,double h,int focus,int gap){
 if(n<1||n+hubs>Max||links>MaxPairs)return;
 const int passes=n>300?6:n>150?10:22;
 const double cell=64;
 int cols=int(clamp(w/cell+3,3,256)),height=int(clamp(h/cell+3,3,256));
 for(int pass=0;pass<passes;pass++){
  for(int i=0;i<cols*height;i++)first[i]=-1;
  for(int i=0;i<n;i++){
   auto& p=rows[i];
   for(int k=n;k<n+hubs;k++){
    auto q=rows[k];
    double dx=p.x-q.x,dy=p.y-q.y;
    if(gap==4 ? (dx*dx+dy*dy<(q.r+12)*(q.r+12)||(__builtin_fabs(dx)<45&&dy>q.r&&dy<q.r+31)) : (__builtin_fabs(dx)<q.r+22&&__builtin_fabs(dy)<q.r+24)||(__builtin_fabs(dx)<82&&dy>0&&dy<q.r+48)){
     double d=length(dx,dy);
     p.x+=d?4*dx/d:4;p.y+=d?5*dy/d:0;
    }
   }
   int bin=int(clamp(p.y/cell+1,1,height-2))*cols+int(clamp(p.x/cell+1,1,cols-2));
   for(int y=-cols;y<=cols;y+=cols)for(int x=-1;x<=1;x++){
    for(int j=first[bin+y+x];j>=0;j=nextPoint[j]){
     auto& q=rows[j];
     double dx=p.x-q.x,dy=p.y-q.y,limit=p.r+q.r+gap,d2=dx*dx+dy*dy;
     if(d2>=limit*limit)continue;
     double d=d2?__builtin_sqrt(d2):1,push=(limit-d)*.48/d;
     if(!d2)dx=1;
     p.x+=dx*push;p.y+=dy*push;
     if(!focus||j){q.x-=dx*push;q.y-=dy*push;}
    }
   }
   nextPoint[i]=first[bin];first[bin]=i;
  }
  for(int i=focus?1:0;i<n;i++){
   rows[i].x=clamp(rows[i].x,22,w-22);rows[i].y=clamp(rows[i].y,25,h-28);
  }
 }
 if(focus||n>=220)return;
 for(int i=0;i<n;i++)head[i]=-1;
 for(int k=0;k<links*2;k++){
  int i=pairs[k];dest[k]=pairs[k^1];nextEdge[k]=head[i];head[i]=k;
 }
 for(int pass=0;pass<(n>120?2:4);pass++){
  bool changed=false;
  for(int i=0;i<n;i++)for(int j=i+1;j<n;j++){
   auto &a=rows[i],&b=rows[j];
   if(a.group!=b.group)continue;
   if(cost(i,b,j,n)+cost(j,a,i,n)+2<cost(i,a,j,n)+cost(j,b,i,n)){
    double x=a.x,y=a.y;a.x=b.x;a.y=b.y;b.x=x;b.y=y;changed=true;
   }
  }
  if(!changed)break;
 }
}
