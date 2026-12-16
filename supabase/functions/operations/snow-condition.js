// Independent, date-only observation; never refresh its date on failure.
export function parseSnowCondition(html, now=Date.now()) {
  const text=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ');
  const match=/zuletzt aktualisiert am\s+(\d{2})\.(\d{2})\.(\d{4})[\s\S]{0,800}?Schneezustand\s*:\s*(Pulverschnee|Nassschnee|Neuschnee|Firn(?:schnee)?|Hartschnee|Pappschnee|Altschnee|Sulzschnee|Kunstschnee|Harsch|präpariert)(?=\s|$)/i.exec(text);
  if(!match)return null;
  const day=`${match[3]}-${match[2]}-${match[1]}`;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  if(day!==today)return null;
  return {condition:match[4],conditionDay:day};
}
export async function resolveSnowCondition(previous,now=Date.now(),fetcher=fetch){
  try {
    const r=await fetcher('https://www.schneehoehen.de/skigebiete/schneebericht/obertauern',{headers:{Accept:'text/html'},signal:AbortSignal.timeout(5000),redirect:'error'});
    console.info('[SCHNEE] Zustand HTTP',r.status);
    if(r.ok){const result=parseSnowCondition(await r.text(),now);console.info('[SCHNEE] Zustand validiert',!!result);if(result)return result;}
  }catch(e){console.warn('[SCHNEE] Zustand Abruffehler',e?.name);}
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  return previous?.conditionDay===today&&previous.condition?{condition:previous.condition,conditionDay:today}:{condition:null,conditionDay:null};
}
