const $ = s=>document.querySelector(s);
const filters = $('#filters'), list = $('#queue'), status = $('[role=status]');
const [speaker,state] = document.querySelectorAll('select');
const names = await fetch('/speakers.json').then(r=>r.json());
for (const [id,[name]] of Object.entries(names)) speaker.add(new Option(name,id));
let key, version=0;

async function api(path,body) {
  const res = await fetch('/api/questions'+path,{
    method:body?'PATCH':'GET',
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(9000)
  });
  if (!res.ok) throw Error(res.status===401?'Check the moderator key.':'Queue unavailable. Please retry.');
  return res.json();
}
async function refresh() {
  const current=++version;
  try {
    const rows = await api('?speaker='+speaker.value+'&state='+state.value);
    if (version!==current) return;
    $('#login').hidden=true;
    filters.hidden=false;
    $('a').href=speaker.value?'/?speaker='+speaker.value:'/';
    status.textContent=rows.length+' shown · highest score first · refreshes every 10 seconds';
    list.replaceChildren(...rows.map(row=>{
      const card=document.createElement('article');
      card.innerHTML='<small></small><p></p><div class="actions"></div>';
      card.querySelector('small').textContent=names[row.speaker][0]+' · '+new Date(row.created).toLocaleTimeString()+' · Score: '+row.score;
      card.querySelector('p').textContent=row.question;
      const actions = {
        pending:[['Approve','approved'],['Decline','hidden']],
        approved:[['Answered','answered'],['Unpublish','hidden']],
        hidden:[['Approve','approved']],
        answered:[['Reopen','approved'],['Unpublish','hidden']]
      };
      for (const [label,next] of actions[state.value]) {
        const button=document.createElement('button');
        button.textContent=label;
        button.onclick=async()=>{
          button.disabled=true;
          try {await api('',{id:row.id,state:next});await refresh();}
          catch {button.disabled=false;status.textContent='Update failed. Try again.';}
        };
        card.querySelector('.actions').append(button);
      }
      return card;
    }));
  } catch(e) {if(current===version) status.textContent=e.message;}
}
$('#login').onsubmit=e=>{
  e.preventDefault();
  key=$('input').value;
  $('input').value='';
  refresh();
};
$('#logout').onclick=()=>location.reload();
speaker.onchange=state.onchange=()=>{list.replaceChildren();refresh();};
setInterval(()=>{if(!filters.hidden && !document.hidden) refresh();},10000);