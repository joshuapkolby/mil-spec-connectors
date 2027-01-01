// Builds the static pages that search engines can read: /connectors/, /guides/, sitemap.xml and robots.txt.
// Usage: node tools/build-pages.js        (needs Playwright with Chromium)
// Everything comes from index.html, so run this again after changing the data, the seller links or the site address.
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),out=(f,s)=>{const p=path.join(root,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s);};
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const site=/<link rel="canonical" href="([^"]+)"/.exec(html)[1],name=/<h1>([^<]+)</.exec(html)[1],icon=/<link rel="icon"[^>]+href="([^"]+)"/.exec(html)[1];
// The top bar matches the viewer. These pages have no script, so each menu entry is a link and the search box is a plain form.
const nav=/<nav class="nav"[\s\S]*?<\/nav>/.exec(html)[0].replace(/<button type="button" data-tool="(\w+)">([\s\S]*?)<\/button>/g,'<a href="/#tool=$1">$2</a>'),mark=/<svg class="mark"[\s\S]*?<\/svg>/.exec(html)[0];
const searchRow=(/<div class="search-row">[\s\S]*?<\/form>/.exec(html)[0]+'</div></div>').replace('<form id="lookup"','<form action="/" method="get"').replace(/<button class="btn" type="button" id="fltClear">.*?<\/button>/,'').replace(/<p class="hint" id="fltStatus".*?<div id="fltOut"><\/div>/,'<button class="primary" type="submit">Show matches</button>').replace('<span id="fltOn"></span>','').replace(/ id="\w+"/g,'');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;

// Families, in the order they are listed. The first pattern that fits the family name, standard or title wins.
const groups=[
 ['mil-dtl-38999-inserts','MIL-DTL-38999 insert arrangements','Contact patterns for D38999 and MS27xxx connectors. Series I, III and IV share one set. Series II has its own.',r=>/38999.*insert reference/.test(r.family)&&!/HD38999/.test(r.family)],
 ['mil-dtl-38999','MIL-DTL-38999 connectors','D38999 Series III and IV, and MS27xxx Series I and II.',r=>/^MIL-DTL-38999/.test(r.family)],
 ['38999-type','38999-type connectors by maker','ITT Cannon, Amphenol, Glenair, Souriau, TE DEUTSCH and Conesys versions of 38999, plus Amphenol HD38999.',r=>/38999/.test(r.family)&&!/Micro38999/.test(r.family)],
 ['mil-dtl-26482','MIL-DTL-26482 connectors and inserts','MS311x, MS312x and MS347x bayonet connectors, with maker versions.',r=>/26482/.test(r.family)],
 ['mil-dtl-5015','MIL-DTL-5015 connectors','MS310x and MS345x connectors under AS50151.',r=>/^MIL-DTL-5015/.test(r.family)],
 ['5015-type','5015-type connectors by maker','Amphenol 97 Series and other connectors that use 5015 inserts.',r=>/5015|Amphenol 97 Series/.test(r.family)],
 ['mil-dtl-83723','MIL-DTL-83723 connectors','Series III bayonet and threaded connectors.',r=>/83723/.test(r.family)],
 ['micro-d','Micro-D and Nano-D connectors','MIL-DTL-83513 and MIL-DTL-32139 types.',r=>/Micro-D|Nano|83513|32139/.test(r.family)],
 ['d-sub','D-Sub connectors','MIL-DTL-24308 types and high-density versions.',r=>/D-Sub|24308|HiPer-D/.test(r.family)],
 ['mighty-mouse','Glenair Mighty Mouse connectors','Series 801, 803, 804 and 805 arrangements.',r=>/Mighty Mouse/.test(r.family)],
 ['glenair-806','Glenair Series 806 and 807 connectors','Mil-Aero and Nett Warrior types.',r=>/Series 80[67]/.test(r.family)],
 ['lemo-b','LEMO B Series connectors','Push-pull circular connectors with 2 to 64 contacts.',r=>/LEMO/.test(r.family)],
 ['fischer','Fischer connectors','Core, Freedom and MiniMax contact blocks.',r=>/Fischer/.test(r.family)],
 ['coaxial','Coaxial and RF connectors','MIL-PRF-39012 types and common coax connectors.',r=>/39012|^Coaxial|Analog monochrome/.test(r.family)],
 ['wire-to-board','Wire-to-board connectors and pin headers','JST, Molex, 0.1 inch pin headers and ribbon cable headers, listed by family and pin count.',r=>r.wtb],
 ['m8-m12-sensor','M8, M12 and 7/8 inch connectors','Round threaded connectors for sensors, machines and industrial networks, in each coding.',r=>/^(M8|M12|7\/8 inch) circular/.test(r.family)],
 ['vehicle','Sealed vehicle connectors','Deutsch DT and DTM and AMP Superseal connectors for trucks and machines.',r=>/DEUTSCH DTM? Series|Superseal/.test(r.family)],
 ['power','Power connectors','IEC 60320 cord connectors, NEMA outlets and plugs, and battery connectors.',r=>/^IEC 60320|^NEMA|XT series/.test(r.family)],
 ['computer-audio-video','USB, video, network, serial and audio connectors','Common electronic interfaces with the function of each pin.',r=>r.port],
 ['other-military','Other military connectors','Audio, shipboard, relay socket, junction module and small circular types.',()=>true]
];

async function collect(){
 const browser=await chromium.launch(),page=await browser.newPage();
 page.on('pageerror',e=>{throw e;});
 await page.goto('file://'+path.join(root,'index.html'));
 const data=await page.evaluate(()=>{
  const seen=new Set(),rows=[],byCode=new Map(arrRows.map(r=>[r.code,r]));
  const face=view=>renderSvg(current,model,view,true,'',false);
  for(const r of searchRows){
   show(resolvePart(r.code));const q=current,l=model;
   // The cable half of a wire-to-board pair is the mirror image, so it shares the header page.
   if(ports[q.port]?.wtb&&q.portPlug)continue;
   if(!l||q.error||seen.has(q.title)||r.text==='Your layout')continue;seen.add(q.title);
   const x=crossRefs(q),arr=byCode.get(q.title),sig=!l.visual&&sigOf(q)||null;
   // Part numbers that use an insert, for each connector series and body style.
   const uses=[];
   if(arr&&q.style==='Insert only')for(const f of Object.values(needFam))if(f.src===arr.fam)for(const [k,t] of [['plug','Cable plug'],['jam','Jam-nut receptacle'],['flange','Flange receptacle']])for(const [g,w] of [['S','sockets'],['P','pins']]){const p=partFor(f,arr,k,g);if(p&&!p.ref)uses.push([f.t,`${t}, ${w}`,p.code]);}
   const m=/^389-II-(.*)$/.exec(q.key||''),h=/^264-(.*)$/.exec(q.key||'');
   const insert=q.style==='Insert only'?null:m?'38999-II/'+m[1]:h?'26482/'+h[1]:/^[A-HJ]\d+$/.test(q.key||'')?q.key:null;
   rows.push({title:q.title,family:q.family||'',style:q.style||'',shell:q.shell||'',port:!!q.port,wtb:!!ports[q.port]?.wtb,half:ports[q.port]?.mate?(q.portPlug?ports[q.port].cb:ports[q.port].eq)[0]:'',name:ports[q.port]?.mate?ports[q.port].t:'',kind:r.text,
    count:(l.pts||[]).length||q.count||0,visual:!!l.visual,facts:[...$('meta').children].map(d=>[d.children[0].textContent,d.children[1].textContent]),
    front:face('front'),rear:l.visual?null:face('rear'),wide:/class="wide/.test(face('front')),
    pins:(l.pts||[]).filter(p=>!p[0].startsWith('~')).map(p=>[p[0],p[3]||l.size||'',sig?.[p[0]]||'']),
    notice:$('notice').textContent,status:$('status').textContent,source:sourceInfo(q,l),refs:getRefs(q).filter(x=>/^https:/.test(x?.[1]||'')).map(x=>[x[0],x[1]]),
    same:x?.same||[],mate:(({mates,must,notes,text,pairs})=>({mates:mates.map(m=>[m.style,m.code,!!m.base]),must,notes,text:pairs.length||/^(This is (a|an) (contact|accessory)|Enter)/.test(text)?'':text}))(mateOf(q)),uses,insert,report:reportUrl(q.title),
    buy:{term:$('buyTerm').textContent,note:$('buyNote').textContent,rows:$('buyLinks').hidden?[]:[...$('buyLinks').children].map(d=>[d.children[0].textContent,[...d.querySelectorAll('a')].map(a=>[a.textContent,a.href])])}});
  }
  return rows;
 });
 await browser.close();return data;
}

function shellPage({url,title,desc,crumbs,body}){
 const abs=u=>site+u.replace(/^\//,''),trail=[['Home','/'],...crumbs];
 const ld={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:trail.map(([n,u],i)=>({'@type':'ListItem',position:i+1,name:n,item:abs(u||url)}))};
 return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${abs(url)}">
<link rel="icon" type="image/png" href="/icon.png">
<link rel="stylesheet" href="/pages.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g,'\\u003c')}</script>
</head>
<body>
<header class="mast"><div class="wrap bar"><a class="brand" href="/">${mark}<span>${esc(name)}</span></a>${nav}</div>
${searchRow}</header>
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb">${trail.map(([n,u])=>u?`<a href="${u}">${esc(n)}</a>`:`<span>${esc(n)}</span>`).join(' / ')}</nav>
${body}
</main>
<footer class="wrap foot">Reference drawings, not wiring instructions. Check the current detail sheet and the actual part before you wire or inspect anything.</footer>
</body>
</html>
`;}
// Repeated text attributes move to pages.css, and each view gets its own ids.
const svg=(s,id)=>s.replace(/ text-anchor="middle" dominant-baseline="central" font-family="Consolas, 'Liberation Mono', monospace" font-weight="700"/g,' class="t"').replace(/diagram-(title|desc)/g,`${id}-$1`).replace(/ pointer-events="none"/g,'').replace(/ class=""/g,'').replace(id==='rear'?/<title>[^<]*<\/title>/g:/$^/g,'');

// Page names use the words people search for, such as "D38999 9-35 (A35)" for the insert that the viewer calls A35.
const portNames={'USB-A':'USB-A','USB-B':'USB-B','USB-MINI-B':'USB Mini-B','USB-MICRO-B':'Micro-USB (Micro-B)','USB3-A':'USB 3.0 Type-A','USB3-B':'USB 3.0 Type-B','USB3-MICRO-B':'USB 3.0 Micro-B','USB-C':'USB-C','THUNDERBOLT-4':'Thunderbolt 3, 4 and 5 (USB-C)','THUNDERBOLT-2':'Thunderbolt 1 and 2','DISPLAYPORT':'DisplayPort','MINI-DISPLAYPORT':'Mini DisplayPort','HDMI-A':'HDMI Type A','HDMI-C':'Mini HDMI (Type C)','HDMI-D':'Micro HDMI (Type D)','DVI-I':'DVI-I','DVI-D':'DVI-D','VGA':'VGA (DB15 HD)','RS-232':'RS-232 DB9 (DE-9)','RS-232 DB-25':'RS-232 DB25','RS-232 RJ45':'RS-232 RJ45 serial','RS-422':'RS-422 terminal block','RS-422 DE-9':'RS-422 DB9 (Sony 9-pin)','RS-423':'RS-423 MMJ (DEC-423)','RS-449':'RS-449 DC-37','RS-449 AUX':'RS-449 secondary channel DE-9','RS-485':'RS-485 terminal block','RS-485 DE-9':'RS-485 DB9 (PROFIBUS)','RS-485 XLR-5':'DMX512 5-pin XLR (RS-485)','RS-530':'RS-530 DB25','RS-530-A':'RS-530-A DB25','RS-366':'RS-366 DB25','RS-170':'RS-170 video BNC','S-VIDEO':'S-Video (4-pin mini-DIN)','PS/2':'PS/2 keyboard and mouse','RJ45':'RJ45 Ethernet','RJ11':'RJ11, RJ14 and RJ25','SATA-DATA':'SATA data','SATA-POWER':'SATA power','ATX-24':'ATX 24-pin power','MOLEX-4':'4-pin Molex power','XLR-3':'XLR 3-pin','TRS-3.5MM':'3.5 mm TRS','TRRS-3.5MM':'3.5 mm TRRS headset','SMA':'SMA connector','RP-SMA':'RP-SMA connector','BNC':'BNC connector','TNC':'TNC connector','N-TYPE':'N-type connector','SMB':'SMB connector','MCX':'MCX connector','MMCX':'MMCX connector','F-TYPE':'F-type coax connector','RCA':'RCA connector','DC-BARREL':'DC barrel jack'};
const dsubNames={'A-1-1':'DE-9 (DB9)','A-2-1':'DA-15 (DB15)','A-3-1':'DB-25','A-4-1':'DC-37 (DB37)','A-5-1':'DD-50 (DB50)','A-1-2':'15-pin high-density','A-2-2':'26-pin high-density','A-3-2':'44-pin high-density','A-4-2':'62-pin high-density','A-5-2':'78-pin high-density','A-6-1':'104-pin high-density'};
function pageName(r){
 const t=r.title,f=r.family,n=r.count,fact=k=>r.facts.find(x=>x[0]===k)?.[1]||'',c=plural(n,'contact'),low=s=>/^[A-Z][a-z0-9]/.test(s)?s[0].toLowerCase()+s.slice(1):s;let m;
 const style=/^(Not|See|Shell style)/.test(r.style)?'':low(r.style.replace(/,? (with|, rear release).*$|,.*$/,''));
 if(r.port){
  const plug=/ PLUG$/.test(t),p=portNames[t.replace(/ PLUG$/,'')];
  if(p)return [p.replace(/ connector$/,plug?' plug':' connector')+(plug&&!/ connector$/.test(p)?' plug':''),r.visual||/connector$/.test(p)?'center conductor and shell':`${n} pins`];
  if(/^(NEMA|IEC)/.test(t))return [t+' '+r.half,r.name.split(', ').slice(1).join(', ')||c];
  const part=/\d/.test(r.buy.term)&&!/ /.test(r.buy.term)?r.buy.term:'';
  if(/^(M8|M12|7\/8)/.test(r.name))return [r.name.replace(/, .*numbering$/,'').replace(/ [^ ]+ power, .*$/,` ${n}-pin`)+(/FEMALE$/.test(t)?' female':' male'),/numbering/.test(r.name)?r.name.replace(/^.*, /,''):c];
  if(/^XT60/.test(t))return [/FEMALE/.test(t)?'XT60 female':'XT60 male','battery connector'];
  if(/^(PIN|IDC) HEADER/.test(t))return [r.name.replace(/, (\d+) × (\d+)$/,' $1x$2'),`${n} contacts, 2.54 mm spacing`];
  return [r.name,part?`${part} ${/^(DEUTSCH|SUPERSEAL)/.test(t)?r.half:'header'}`:c];
 }
 if(/^MIL-DTL-38999 insert/.test(f))return [`D38999 ${fact('Insert').replace(/^.*\/ /,'')} (${t})`,c];
 if((m=/^38999-II\/(.*)$/.exec(t)))return [`MIL-DTL-38999 Series II ${m[1]}`,c];
 if((m=/^26482\/(.*)$/.exec(t)))return [`MIL-DTL-26482 ${m[1]}`,c];
 if((m=/^24308\/(.*)$/.exec(t)))return [`${dsubNames[m[1]]} D-Sub`,'MIL-DTL-24308'];
 if((m=/^HD38999\/(.*)$/.exec(t)))return [`Amphenol HD38999 ${m[1]}`,c];
 if((m=/^(2M805|806)\/(.*)$/.exec(t)))return [`${m[1]==='806'?'Glenair 806':'Amphenol 2M805'} ${m[2]}`,c];
 if(/^Fischer/.test(f))return [/^LP360/.test(t)?`Fischer ${t.replace('PLUG','plug')}`:/^MINIMAX/.test(t)?t.replace('MINIMAX','Fischer MiniMax'):`Fischer Core ${t}`,c];
 if(/^M39012/.test(t))return [`${t} ${f.replace(/^.*Series (\S+) coaxial$/,'$1').replace(/^N$/,'Type N')} ${style}`,'MIL-PRF-39012'];
 if(/^MIL-DTL-5015/.test(f))return [t,`5015 insert ${fact('Insert')}, ${c}`];
 if(/commercial insert$/.test(f))return [`Amphenol ${t}`,c+', 5015 type'];
 if(/^(MIL-|AS)/.test(f)){const tag=/38999|26482/.test(f)?f.replace(/^MIL-DTL-/,''):/83513/.test(f)?'Micro-D':/24308/.test(f)?'D-Sub':/32139/.test(f)?'Nano-D':'';return [t,[c,tag,style].filter(Boolean).join(', ')];}
 const maker=(/^(ITT Cannon|TE DEUTSCH|Amphenol|Glenair|Souriau|Conesys|Cinch|Positronic|AirBorn|LEMO)/.exec(f)||[''])[0];
 const tag=(/(?:38999|26482|83723) Series I{1,3}|5015|Micro-D|D-Sub|HiPer-D|Mighty Mouse|ARINC 801|Nano/.exec(f)||[''])[0].replace(/^5015$/,'5015 type');
 return [`${maker} ${t}`.trim(),[c,tag].filter(Boolean).join(', ')];
}
function connectorPage(r,ctx){
 const {link,groupOf,near}=ctx,g=groupOf(r),fact=k=>r.facts.find(f=>f[0]===k)?.[1],n=r.count;
 const contacts=fact('Contacts')||'',shellText=r.shell&&!r.port&&/^\d/.test(r.shell)&&!/shell$/.test(r.shell)?`, shell size ${r.shell}`:'';
 const isInsert=r.style==='Insert only';
 const lead=r.half?`Pinout of the ${r.name.replace(/, .*$/,'')} ${r.half}, with ${plural(n,'contact')}. ${r.wtb?'The cable half is the mirror image. ':''}`.trim():r.port?`Pinout of the ${r.kind.replace(/ • .*$/,'')} ${/PLUG$/.test(r.title)?'cable plug':'connector'}, with ${plural(n,'contact')}.${fact('View')?` The drawing shows the ${fact('View').charAt(0).toLowerCase()+fact('View').slice(1)}.`:''}`:
  isInsert?`${r.title} is a contact arrangement for ${r.family.replace(/ insert reference$/,'')} connectors${shellText}. It has ${contacts.replace(/ pins\b/,' contacts').replace(' · ',', size ')||plural(n,'contact')}.`:
  `${r.title}: ${/^Not /.test(r.style)||!r.style?'':r.style.charAt(0).toLowerCase()+r.style.slice(1)+', '}${r.family.replace(/ • /g,', ')}${shellText}. Contacts: ${contacts.replace(' · ',', size ')||n}.`;
 const named=r.pins.some(p=>p[2]),sized=r.pins.some(p=>p[1]);
 const table=(rows)=>`<table><thead><tr><th>Pin</th>${sized?'<th>Contact size</th>':''}${named?'<th>Function</th>':''}</tr></thead><tbody>${rows.map(p=>`<tr><td>${esc(p[0])}</td>${sized?`<td>${p[1]?'#'+esc(p[1]):''}</td>`:''}${named?`<td>${esc(p[2])}</td>`:''}</tr>`).join('')}</tbody></table>`;
 const cols=named?2:4,per=Math.max(6,Math.ceil(r.pins.length/cols)),parts=[];for(let i=0;i<r.pins.length;i+=per)parts.push(r.pins.slice(i,i+per));
 const pn=encodeURIComponent(r.title),codes=list=>`<ul class="codes">${list.map(([label,code])=>`<li>${label?`<span>${esc(label)}</span> `:''}${link(code)}</li>`).join('')}</ul>`;
 const uses={};for(const [fam,what,code] of r.uses)(uses[fam]??=[]).push([what,code]);
 const [pName,pRest]=pageName(r);
 const mt=r.mate,base=mt.mates.some(m=>m[2]);
 const mateCard=mt.mates.length||mt.text?`<section class="card"><h2>Mating connector</h2>${mt.mates.length?`<p>${esc(r.title)} mates with ${mt.mates.length>1?'any of these':'this connector'}:</p>${codes(mt.mates)}${base?'<p class="hint">Base numbers only. Add the maker’s option codes.</p>':''}`:`<p>${esc(mt.text)}</p>`}${mt.must.length?`<h3>What the other half must have</h3><dl>${mt.must.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:''}${mt.notes.length?`<ul class="hint">${mt.notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}<p><a href="/#mate=${pn}">Open the mating connector finder</a> <span class="hint">${mt.mates.length?'It adds seller links and maker options.':'Enter any part number to find its other half.'} A suggested number is not always a part that is made.</span></p></section>`:'';
 const body=`<h1>${esc(pName)} pinout</h1>
<p class="lead">${esc(lead)}</p>
<p class="actions"><a class="button" href="/#pn=${pn}">Open in the viewer</a><a class="button plain" href="/#print=${pn}">Print pinout sheet</a></p>
<section class="card faces${r.wide?' stack':''}"><figure>${svg(r.front,'front')}<figcaption>${r.visual?'Front view':'Mating face'}. ${esc(r.status.replace(/ ?Click a pin to see what it does\./,''))}</figcaption></figure>${r.rear?`<figure>${svg(r.rear,'rear')}<figcaption>Rear view, mirrored. This is the side ${r.wtb?'that faces the board':'the wires enter'}.</figcaption></figure>`:''}</section>
<section class="card source"><h2>Source</h2><p><b>${esc(r.source.kind)}</b> <span class="check ${r.source.state}">${esc(r.source.check)}</span></p><p>${esc(r.source.src.replace(/\.?$/,'.'))} ${esc(r.source.more||'')}</p>${r.refs.length?`<ul>${[...new Map(r.refs.map(x=>[x[1],x])).values()].map(([t,u])=>`<li><a href="${esc(u)}" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>`:''}<p><a href="${esc(r.report)}" rel="nofollow noopener">Report an error</a> <span class="hint">Opens a public form on GitHub. You need a free account.</span></p></section>
<div class="two"><section class="card"><h2>Part details</h2><dl>${r.facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="notice">${esc(r.notice)}</p></section>
<section class="card"><h2>Pin table</h2>${r.pins.length?`<div class="pins${named?' named':''}">${parts.map(table).join('')}</div>${named?'':'<p class="hint">These are contact positions. The signals depend on your equipment.</p>'}`:'<p>The source drawing does not number the contacts.</p>'}</section></div>
${mateCard}
${r.uses.length?`<section class="card"><h2>Part numbers that use ${esc(r.title)}</h2><p class="hint">Common finishes and normal keying. Other class, finish and keying letters use the same contact arrangement.</p>${Object.entries(uses).map(([f,l])=>`<h3>${esc(f)}</h3>${codes(l)}`).join('')}</section>`:''}
${r.insert&&ctx.has(r.insert)||r.same.length?`<section class="card"><h2>Related part numbers</h2>${r.insert&&ctx.has(r.insert)?`<h3>Insert arrangement</h3>${codes([['',r.insert]])}`:''}${r.same.length?`<h3>Same configuration from other makers</h3>${codes(r.same)}`:''}</section>`:''}
${r.buy.rows.length?`<section class="card"><h2>Where to buy</h2><p class="code">${esc(r.buy.term)}</p>${r.buy.note?`<p class="hint">${esc(r.buy.note)}</p>`:''}${r.buy.rows.map(([t,l])=>`<p class="shop"><span class="tag">${esc(t)}</span> ${l.map(([a,u])=>`<a href="${esc(u)}" rel="nofollow noopener">${esc(a)}</a>`).join(' ')}</p>`).join('')}<p class="hint">Links open a search for this part. A decoded number is not always a part that is made.</p></section>`:''}
${near.length?`<section class="card"><h2>More ${esc(g[1])}</h2>${codes(near.map(x=>[plural(x.count,'contact'),x.title]))}<p><a href="/connectors/${g[0]}">See all ${esc(g[1])}</a></p></section>`:''}`;
 return shellPage({url:'/connectors/'+ctx.slugOf(r.title),title:`${pName} pinout${pRest?', '+pRest:''}`,desc:`${lead} See the mating face, ${r.rear?'rear view, ':''}pin table, ${r.mate.mates.length?'mating connector, ':''}source and part details.`.slice(0,300),crumbs:[['Connector pages','/connectors/'],[g[1],'/connectors/'+g[0]],[r.title,null]],body});
}

(async()=>{
 const rows=await collect(),slugs=new Map(),used=new Set(groups.map(g=>g[0]));
 for(const r of rows){let s=slug(r.title),i=2;while(used.has(s))s=slug(r.title)+'-'+i++;used.add(s);slugs.set(r.title,s);}
 const groupOf=r=>r.group??=groups.find(g=>g[3](r)),members=new Map(groups.map(g=>[g[0],[]]));
 for(const r of rows)members.get(groupOf(r)[0]).push(r);
 const slugOf=t=>slugs.get(t),has=t=>slugs.has(t);
 const link=code=>has(code)?`<a href="/connectors/${slugOf(code)}">${esc(code)}</a>`:`<a href="/#pn=${encodeURIComponent(code)}">${esc(code)}</a>`;
 fs.rmSync(path.join(root,'connectors'),{recursive:true,force:true});fs.rmSync(path.join(root,'guides'),{recursive:true,force:true});
 const urls=['/','/connectors/','/guides/'];
 for(const [id,,,] of groups){
  const list=members.get(id);
  list.forEach((r,i)=>{
   const near=[];for(let d=1;near.length<12&&d<list.length;d++)for(const j of [i-d,i+d])if(list[j]&&near.length<12)near.push(list[j]);
   out(`connectors/${slugOf(r.title)}.html`,connectorPage(r,{link,groupOf,near,has,slugOf}));urls.push('/connectors/'+slugOf(r.title));
  });
 }
 const shown=groups.filter(g=>members.get(g[0]).length);
 for(const [id,title,text] of shown){
  const list=members.get(id);
  out(`connectors/${id}.html`,shellPage({url:'/connectors/'+id,title:`${title}: pinouts and mating faces`,desc:`${text} ${list.length} pages with the mating face, pin table and source.`,crumbs:[['Connector pages','/connectors/'],[title,null]],
   body:`<h1>${esc(title)}</h1><p class="lead">${esc(text)}</p><section class="card scroll"><table class="index"><thead><tr><th>Part or insert</th><th>Contacts</th><th>Shell</th><th>Type</th></tr></thead><tbody>${list.map(r=>`<tr><td><a href="/connectors/${slugOf(r.title)}">${esc(r.title)}</a></td><td>${r.count}</td><td>${esc(r.port?'':r.shell)}</td><td>${esc(r.style==='Insert only'?'Insert':r.half?`${r.name}, ${r.half}`:r.port?r.kind.replace(/ • .*$/,'')+(/PLUG$/.test(r.title)?', cable plug':''):[r.style,r.family.replace(/ • .*$/,'')].filter(Boolean).join(', '))}</td></tr>`).join('')}</tbody></table></section>`}));
  urls.push('/connectors/'+id);
 }
 out('connectors/index.html',shellPage({url:'/connectors/',title:'Connector pinouts by family',desc:`${rows.length} connector and insert pages with mating faces, pin tables and sources. Browse MIL-DTL-38999, 26482, 5015, Micro-D, D-Sub, LEMO, M12, JST, Molex, Deutsch, NEMA, USB and more.`,crumbs:[['Connector pages',null]],
  body:`<h1>Connector pinouts by family</h1><p class="lead">${rows.length.toLocaleString('en-US')} pages, each with the mating face, pin table, source and part details. To look up another part number, use the search box at the top.</p><div class="tiles">${shown.map(([id,t,text])=>`<a class="card tile" href="/connectors/${id}"><b>${esc(t)}</b><span>${esc(text)}</span><small>${plural(members.get(id).length,'page')}</small></a>`).join('')}</div>`}));
 // Each guide file starts with its title and description in a comment.
 const guides=fs.readdirSync(path.join(__dirname,'guides')).filter(f=>f.endsWith('.html')).sort().map(f=>{
  const s=fs.readFileSync(path.join(__dirname,'guides',f),'utf8'),m=/^<!--\s*title:\s*(.+)\n\s*desc:\s*(.+)\n-->\n/.exec(s);
  const id=f.replace(/^\d+-|\.html$/g,'');
  const body=s.slice(m[0].length).replace(/\{\{pn:([^}]+)\}\}/g,(_,c)=>link(c)).replace(/\{\{face:([^}]+)\}\}/g,(_,c)=>{const r=rows.find(x=>x.title===c);return `<div class="faces"><figure>${svg(r.front,'front')}<figcaption>Mating face</figcaption></figure><figure>${svg(r.rear,'rear')}<figcaption>Rear view, mirrored</figcaption></figure></div>`;});
  return {id,title:m[1],desc:m[2],body};
 });
 for(const g of guides){out(`guides/${g.id}.html`,shellPage({url:'/guides/'+g.id,title:g.title,desc:g.desc,crumbs:[['Guides','/guides/'],[g.title,null]],body:`<article class="card guide"><h1>${esc(g.title)}</h1>${g.body}</article>`}));urls.push('/guides/'+g.id);}
 out('guides/index.html',shellPage({url:'/guides/',title:'Connector guides',desc:'Short guides to identifying connectors and reading part numbers and pinouts.',crumbs:[['Guides',null]],body:`<h1>Connector guides</h1><div class="tiles">${guides.map(g=>`<a class="card tile" href="/guides/${g.id}"><b>${esc(g.title)}</b><span>${esc(g.desc)}</span></a>`).join('')}</div>`}));
 out('icon.png',Buffer.from(icon.split(',')[1],'base64'));
 out('robots.txt',`User-agent: *\nAllow: /\nSitemap: ${site}sitemap.xml\n`);
 out('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u=>`<url><loc>${site}${u.slice(1)}</loc></url>`).join('\n')}\n</urlset>\n`);
 console.log(`${rows.length} connector pages, ${shown.length} family pages, ${guides.length} guides, ${urls.length} addresses in the sitemap`);
})();
