export async function request(path,method='GET',body){const token=sessionStorage.getItem('token');const res=await fetch('/api'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});if(res.status===204)return null;const data=await res.json();if(!res.ok)throw Object.assign(new Error(data.message||'Request failed'),{status:res.status});return data;}
export const getEvents=()=>request('/events');export const createEvent=e=>request('/events','POST',e);export const updateEvent=(id,e)=>request('/events/'+id,'PUT',e);export const deleteEvent=id=>request('/events/'+id,'DELETE');export const addRsvp=(id,a)=>request('/events/'+id+'/rsvp','POST',a);export const cancelRsvp=(id,a)=>request('/events/'+id+'/rsvp/'+a,'DELETE');

export function reviewEvent(event, action, rejectionReason) {
  return request('/events/'+event._id+'/'+action, 'PATCH', {
    expectedRevision: event.revision, rejectionReason
  });
}
