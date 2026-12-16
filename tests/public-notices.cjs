const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({escapeHTML:v=>String(v??'').replace(/</g,'&lt;'),Intl,Date});
vm.runInContext(fs.readFileSync('js/notice-icons.js','utf8'),ctx);
const html=fs.readFileSync('status.html','utf8');vm.runInContext(html.slice(html.indexOf('function cleanPublicNoticeBody'),html.indexOf('function itemRow')),ctx);
vm.runInContext(`const now=new Date('2026-12-15T10:00:00Z'); const x={technical_fault:true,technical_public:true,technical_notice:{message:'Defekt',symbol:'technical'},operation_notice:{message:'Info',symbol:'info',hours:'custom',day:'2026-12-16',start:'09:00:00',end:'15:00:00',expiry:'2026-12-16T18:00'}};`,ctx);
for(const [expr,want] of [['technicalNotice(x).message','Defekt'],['visibleNotice(x,now).message','Info'],['noticeHours(x,now)','Morgen 09:00–15:00 Uhr'],['visibleNotice(x,new Date("2026-12-17"))',null],['technicalNotice({...x,technical_fault:false})',null],['noticeLine({message:"<script>",symbol:"none",color:"bad"}).includes("&lt;script>")',true],['noticeLine(technicalNotice(x)).includes("<svg")',true]])assert.equal(vm.runInContext(expr,ctx),want);
console.log('7 public notice checks passed');

const a='Betriebshinweis: KaiserBob – Betrieb nur im Sommer.', b='Betriebshinweis: SnowPark – Öffnung am 19. Dezember.';
const clean=v=>vm.runInContext('cleanPublicNoticeBody('+JSON.stringify(v)+')',ctx);
assert.equal(clean([a,b,a,b].join('\n')),[a,b].join('\n'));
assert.equal(clean(clean(a+'\n'+a)),a);
assert.equal(clean('Andere Meldung\n'+a+'\nAndere Meldung'),'Andere Meldung\n'+a+'\nAndere Meldung');
console.log('3 body dedup checks passed');
