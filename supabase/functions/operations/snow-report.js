// Normalized, authorized HTTPS feed. No provider-specific assumptions.
export function normalizeSnowReport(raw, now=Date.now()) {
  const at=typeof raw?.at==='string'?Date.parse(raw.at):NaN;
  if(!Number.isFinite(at)||at>now+300000||now-at>36*3600000) throw Error('Invalid snow report timestamp');
  const cm=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=2000?Math.round(v):null;
  const snow=cm(raw.snow), valleySnow=cm(raw.valleySnow);
  if(snow===null||valleySnow===null) throw Error('Invalid snow depths');
  const lastSnow=typeof raw.lastSnow==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(raw.lastSnow)?raw.lastSnow:null;
  return {at:new Date(at).toISOString(),snow,valleySnow,fresh:cm(raw.fresh),lastSnow,condition:typeof raw.condition==='string'?raw.condition.slice(0,80):null,status:'current',...(raw.timestampKind==='retrieval'?{timestampKind:'retrieval'}:{})};
}
export function parseOfficialSnow(raw, now) {
  const m=raw?.markers;
  const cm=v=>typeof v==='string'&&/^\d+(?:[.,]\d+)?\s*cm$/i.test(v.trim())?Number(v.trim().replace(/\s*cm$/i,'').replace(',','.')):null;
  const d=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(m?.SNOW_DATE_LAST_SNOW||'');
  const lastSnow=d?`${d[3]}-${d[2]}-${d[1]}`:null;
  return {...normalizeSnowReport({at:new Date(now).toISOString(),snow:cm(m?.SNOW_HEIGHT_BERG),valleySnow:cm(m?.SNOW_HEIGHT_TAL),fresh:cm(m?.SNOW_NEW24),lastSnow},now),timestampKind:'retrieval'};
}
export async function fetchSnowReport(url, token, now=Date.now(), fetcher=fetch) {
  if(!url) return null;
  if(new URL(url).protocol!=='https:') throw Error('HTTPS required');
  const response=await fetcher(url,{headers:{Accept:'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},redirect:'error',signal:AbortSignal.timeout(5000)});
  console.info('[SCHNEE] Höhen HTTP',response.status);
  if(!response.ok) throw Error('Snow feed unavailable');
  const raw=await response.json();
  console.info('[SCHNEE] JSON empfangen; markers vorhanden',!!raw?.markers);
  return new URL(url).hostname==='www.obertauern.com' ? parseOfficialSnow(raw,now) : normalizeSnowReport(raw,now);
}

// Keep the original observation timestamp; a failed fetch never refreshes it.
export async function resolveSnowReport({sources=[], previous=null, now=Date.now(), fetcher=fetch}={}) {
  for(const source of sources) {
    if(!source?.url) continue;
    try {
      const report=await fetchSnowReport(source.url,source.token,now,fetcher);
      if(report) {
        console.info('[SCHNEE] Validiert',report.snow,report.valleySnow,report.fresh);
        // Do not replace a newer valid observation with an older one.
        if(previous && Date.parse(previous.at)>Date.parse(report.at)) {
          try { return {...normalizeSnowReport(previous,now),status:'cached'}; } catch {}
        }
        return report;
      }
    } catch (e) { console.warn('[SCHNEE] Höhenabruf fehlgeschlagen', e?.name, /^(Invalid snow report timestamp|Invalid snow depths|Snow feed unavailable|HTTPS required)$/.test(e?.message)?e.message:'Transport oder JSON-Fehler'); }
  }
  if(previous) {
    try { return {...normalizeSnowReport(previous,now),status:'cached'}; } catch {
      const at=Date.parse(previous.at);
      if(Number.isFinite(at)&&at<=now&&now-at>36*3600000) {
        try { return {...normalizeSnowReport(previous,at),status:'stale'}; } catch {}
      }
    }
  }
  return {status:'unavailable',at:null,snow:null,valleySnow:null,fresh:null,lastSnow:null,condition:null};
}
