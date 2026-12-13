const manualTypes = ['lift','hut','offer'];
function compareResortItems(a,b){
 if(a.type===b.type && manualTypes.includes(a.type)){
  const rank=(a.sort_position ?? 2147483647)-(b.sort_position ?? 2147483647);if(rank)return rank;
 }
 return a.name.localeCompare(b.name,'de',{numeric:true,sensitivity:'base'})||String(a.id).localeCompare(String(b.id));
}
