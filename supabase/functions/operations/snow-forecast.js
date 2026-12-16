// Open-Meteo hourly snowfall is the sum for the preceding hour.
// Start with the next hourly endpoint, excluding the already elapsed hour.
export function snowForecast(values,index){
  return Object.fromEntries([24,48,72].map(hours=>{
    const a=Array.isArray(values)&&Number.isInteger(index)&&index>=0?values.slice(index+1,index+1+hours):[];
    return [hours,a.length===hours&&a.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0)?Math.round(a.reduce((sum,v)=>sum+v,0)*10)/10:null];
  }));
}
