const $ = s => document.querySelector(s);
const select = $('#speaker'), question = $('#question'), form = $('form'), button = $('form button');
const status = $('[role=status]');
const speakers = await fetch('/speakers.json').then(r=>r.json()).catch(()=>null);
if (!speakers) {
  status.textContent = 'Could not load speakers. Refresh to retry.';
  throw Error('Speaker list unavailable');
}
for (const [id,[name]] of Object.entries(speakers)) select.add(new Option(name,id));

function update() {
  const id = select.value;
  $('#session').hidden = !id;
  if (id) {
    const [name,title] = speakers[id];
    $('small').textContent = name;
    $('strong').textContent = title === 'Panel' ? speakers.panel[1] : title;
    $('#session img').hidden = id === 'panel';
    if (id !== 'panel') $('#session img').src = '/photos/'+id+'.webp';
  }
  history.replaceState(null,'',id ? '?speaker='+id : '/');
}
select.value = new URL(location.href).searchParams.get('speaker') || '';
if (!select.value) select.selectedIndex = 0;
select.onchange = update;
update();
button.disabled = false;
question.oninput = () => {
  $('output').textContent = question.value.length+' / 400';
  question.setCustomValidity(question.value.trim() ? '' : 'Please enter a question.');
};

let last, id;
form.onsubmit = async event => {
  event.preventDefault();
  const entry = {speaker:select.value,question:question.value.trim()};
  if (JSON.stringify(entry) !== last) {
    last = JSON.stringify(entry);
    id = crypto.randomUUID();
  }
  button.disabled = select.disabled = question.disabled = true;
  status.textContent = 'Sending…';
  try {
    const res = await fetch('/api/questions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...entry,id}),signal:AbortSignal.timeout(12000)});
    if (res.status === 429) {status.textContent='Please wait a minute and try again.';return;}
    if (!res.ok || !(await res.json()).ok) throw Error();
    form.hidden = true;
    status.textContent = 'Awaiting moderator approval for '+speakers[entry.speaker][0]+'.';
    $('#again').hidden = false;
    last = null;
  } catch {
    status.textContent = 'Could not confirm delivery. Your question is still here. Try again.';
  } finally {
    button.disabled = select.disabled = question.disabled = false;
  }
};
$('#again').onclick = () => {
  $('#again').hidden = true;
  status.textContent = question.value = '';
  $('output').textContent = '0 / 400';
  form.hidden = false;
  question.focus();
};
const board = $('#board'), feed = $('#feed'), notice = $('#notice');
let generation = 0;

function card(row) {
  const article = document.createElement('article');
  article.innerHTML = '<small></small><p></p><div class="votes"><button aria-label="Upvote">↑</button><b></b><button aria-label="Downvote">↓</button></div>';
  article.querySelector('small').textContent = speakers[row.speaker][0];
  article.querySelector('p').textContent = row.question;
  article.querySelector('b').textContent = row.score;
  const buttons = article.querySelectorAll('button');
  if (row.state === 'answered') {
    article.querySelector('.votes').textContent = 'Answered · Score: '+row.score;
    return article;
  }
  buttons.forEach((button,i)=>{
    const direction = i ? -1 : 1;
    button.setAttribute('aria-pressed',String(row.mine===direction));
    button.onclick = async () => {
      buttons.forEach(b=>b.disabled=true);
      notice.textContent = '';
      try {
        const res = await fetch('/api/votes',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:row.id,value:row.mine===direction?0:direction}),
          signal:AbortSignal.timeout(8000)
        });
        if (!res.ok) throw Error();
      } catch {
        notice.textContent = 'Vote not confirmed. Check the score and try again.';
      } finally {
        buttons.forEach(b=>b.disabled=false);
        await refreshBoard();
      }
    };
  });
  return article;
}

let previous;
async function refreshBoard() {
  const current = ++generation;
  try {
    const response = await fetch('/api/board?speaker='+board.value,{signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error();
    const rows = await response.json();
    if (generation!==current) return;
    const snapshot = JSON.stringify(rows);
    if (snapshot !== previous) {
      feed.replaceChildren(...rows.map(card));
      previous = snapshot;
    }
    $('#empty').textContent = rows.length ? '' : 'No approved questions yet.';
  } catch {
    if (generation===current) $('#empty').textContent = 'Board unavailable. Retrying shortly.';
  }
}

for (const [id,[name]] of Object.entries(speakers)) board.add(new Option(name,id));
function filterBoard(id) {
  board.value = id;
  previous = null;
  feed.replaceChildren();
  refreshBoard();
}
board.onchange = () => filterBoard(board.value);
select.onchange = () => {update();filterBoard(select.value);};
filterBoard(select.value);
setInterval(()=>{if (!document.hidden) refreshBoard();},10000);
