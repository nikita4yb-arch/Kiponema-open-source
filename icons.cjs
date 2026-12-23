const {icons}=require('lucide-react')
const names=Object.keys(icons).sort()
const valid=name=>typeof name==='string'&&Object.hasOwn(icons,name)
const dictionary={
 Sprout:'росток сад kiponema кипонема память',Users:'команда группа team друзья люди',Gamepad2:'игра проект геймпад',Armchair:'комнаты мебель окружение',Workflow:'архитектура процесс поток',ShieldCheck:'безопасность компьютер защита сети',ShieldCog:'защита безопасность операционных систем',Binary:'числа двоичный логика',Languages:'языки иностранный перевод',BrainCircuit:'мозг визуализация нейросеть',UserRound:'личный профиль человек',ChartSpline:'оптимизация методы график',Microscope:'исследования наука методы',Bot:'навыки codex ии робот',Braces:'ооп c# код программирование',Leaf:'осень лист сад',Scale:'право закон весы',BriefcaseBusiness:'предпринимательство бизнес работа',DraftingCompass:'проектирование черчение',Wallet:'финансы экономика деньги',Plug:'подключение ии интеграции',Terminal:'терминал программирование код',ClipboardList:'задачи поручения список',Globe:'web интернет сайт мир',Rocket:'готовность платформа запуск',ListChecks:'задачи поручения дела',PanelsTopLeft:'интерфейс продукт окно дизайн',Folders:'проекты папки',Brain:'психология мозг',Church:'религия церковь',Network:'сети сеть передача связи',Archive:'архив слепок история',Camera:'снимок камера фото слепок',CalendarClock:'календарь сроки время',ChartBellCurve:'статистика вероятность график',FlaskConical:'эксперименты наука химия',Hash:'теория чисел математика',KeyRound:'доверие ключ пароль память',CircleQuestionMark:'вопрос проверить уточнить',MessageCircle:'чат сообщения учеба',ClockArrowLeft:'история архив время',Landmark:'философия здание',FileUp:'формат передача файл',Mail:'почта письмо среда',Smartphone:'мобильный телефон',BookOpen:'книга чтение учёба учеба',GraduationCap:'учёба образование курс',Lightbulb:'идея мысль',Heart:'здоровье сердце',Star:'звезда избранное',Music:'музыка звук',House:'дом жилье',Car:'машина авто',Plane:'самолёт путешествия',Palette:'дизайн палитра цвет',Database:'база данных хранилище',CodeXml:'код разработка',Coffee:'кофе отдых',Image:'картинка фото изображение',BookMarked:'заметки записи',Folder:'папка',FileText:'документ текст',Laptop:'ноутбук компьютер',Monitor:'экран монитор',Server:'сервер vps',Dumbbell:'спорт тренировка',ShoppingCart:'покупки корзина',Map:'карта мир',Cake:'праздник день рождения',PawPrint:'животные',Apple:'яблоко еда',Sun:'солнце',Moon:'луна',AlarmClock:'будильник часы',Cloud:'облако',Boxes:'ящики коробки',Shapes:'множества логика геометрия'
}
const rules=[
 [/комнат|окружен/,'Armchair'],[/архив/,'Archive'],[/слепок/,'Camera'],[/архитектур/,'Workflow'],[/безопасность операц/,'ShieldCog'],[/безопасност/,'ShieldCheck'],[/множест/,'Shapes'],[/иностранн/,'Languages'],[/визуализац/,'BrainCircuit'],[/личный профиль/,'UserRound'],[/оптимизац/,'ChartSpline'],[/исследовательск/,'Microscope'],[/codex/,'Bot'],[/ооп|c#/,'Braces'],[/осень/,'Leaf'],[/права|юридич/,'Scale'],[/предприним/,'BriefcaseBusiness'],[/проектной/,'DraftingCompass'],[/экономик|финанс/,'Wallet'],[/подключение ии/,'Plug'],[/языкам программ/,'Terminal'],[/сайт/,'Globe'],[/платформа и/,'Rocket'],[/поручен/,'ListChecks'],[/мобильн/,'Smartphone'],[/интерфейс/,'PanelsTopLeft'],[/задачи/,'ClipboardList'],[/проект/,'Folders'],[/психолог/,'Brain'],[/религи/,'Church'],[/сети/,'Network'],[/календар/,'CalendarClock'],[/вероятност/,'ChartBellCurve'],[/эксперимент/,'FlaskConical'],[/чисел/,'Hash'],[/доверия/,'KeyRound'],[/уточнить|проверить/,'CircleQuestionMark'],[/чат/,'MessageCircle'],[/истори/,'ClockArrowLeft'],[/философ/,'Landmark'],[/передача работ/,'FileUp'],[/почты/,'Mail'],[/команд|team/,'Users'],[/игр/,'Gamepad2'],[/kiponema|кипонем/,'Sprout']
]
const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[-_ ]/g,'')
function search(q=''){
 const words=q.trim().split(/\s+/).map(norm)
 return names.filter(n=>words.every(w=>norm(n+' '+(dictionary[n]||'')).includes(w)))
}
function suggest(title){
 const found=rules.find(([r,n])=>valid(n)&&r.test(title.toLowerCase()))
 if(found)return found[1]
 const terms=title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(s=>s.length>2)
 for(const word of terms){
  const n=Object.keys(dictionary).find(n=>valid(n)&&dictionary[n].split(' ').some(t=>norm(t)===norm(word)))
  if(n)return n
 }
 return 'Folder'
}
module.exports={names,valid,search,suggest}
