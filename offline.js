// Pending changes belong to the account that created them. Keep a retryable
// action in storage on downtime, throttling, expiry or connection loss.
export async function replay(items, send, commit) {
  const conflicts = [];
  let sent = 0;
  for (const item of items) {
    let response;
    try {
      response = await send(item.path, {
        ...item.data,
        offlineOwner: item.owner,
      });
    } catch {
      break;
    }
    if (response.ok) sent++;
    else if ([400, 403, 404, 409, 422].includes(response.status)) {
      const body = await response.json().catch(() => ({}));
      conflicts.push(
        item.path.split("/")[1] + " · " + (body.error || response.status),
      );
    } else break;
    commit(item);
  }
  return { sent, conflicts };
}

// Keep the offline desk useful without copying the directory or medical history.
export function snapshot({user,visits},today,now=Date.now()){
  if(!["admin","reception","doctor"].includes(user.role))return null;
  return {
    expires:now+15*60*1000, date:today,
    user:{role:user.role,name:user.role,doctor:user.doctor,offlineKey:user.offlineKey},
    patients:[],tasks:[],support:[],family:[],
    visits:visits.filter(v=>v.date===today&&v.active).map(
      ({ref,date,time,doctor,provider,state,revision,actions,token,fee})=>({
        ref,date,time,doctor,provider,state,revision,token,fee,
        active:true,name:ref,history:[],department:"",
        actions:actions.filter(a=>!["Rejected","Rescheduled"].includes(a))
      })
    )
  };
}
export const currentSnapshot=(data,today,now=Date.now())=>
  Boolean(data&&data.date===today&&data.expires>now&&data.expires<=now+900000);
