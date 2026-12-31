import speakers from './speakers.json';

const reply = (body, status = 200) => Response.json(body, {status, headers:{'Cache-Control':'no-store'}});

async function authorized(request, env) {
  if (!env.MODERATOR_KEY) return false;
  const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return crypto.subtle.timingSafeEqual(await digest(request.headers.get('Authorization') || ''), await digest('Bearer ' + env.MODERATOR_KEY));
}

const states = ['pending','approved','hidden','answered'];
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);

async function board(request,env,url) {
  const cookie = request.headers.get('Cookie')?.match(/(?:^|; *)qa_voter=([^;]+)/)?.[1];
  const voter = validId(cookie) ? cookie : crypto.randomUUID();
  const speaker = url.searchParams.get('speaker') || '';
  const rows = await env.DB.prepare(`
    SELECT q.id,q.speaker,q.question,m.state,coalesce(sum(v.value),0) score,
      coalesce(max(CASE WHEN v.voter=? THEN v.value END),0) mine
    FROM moderation m JOIN questions q ON q.id=m.id LEFT JOIN votes v ON v.id=q.id
    WHERE m.state IN ('approved','answered') AND (?='' OR q.speaker=?)
    GROUP BY q.id ORDER BY m.state='answered',score DESC,q.created DESC LIMIT 200
  `).bind(voter,speaker,speaker).all();
  const response = reply(rows.results);
  if (voter !== cookie) response.headers.set('Set-Cookie',
    'qa_voter='+voter+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age=2592000'+(url.protocol==='https:'?'; Secure':''));
  return response;
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const {method} = request;
    if (url.pathname==='/api/board' && method==='GET') return board(request,env,url);
    const voting = url.pathname==='/api/votes' && method==='POST';
    if (!voting && url.pathname!=='/api/questions') return reply({},404);
    if (!['GET','POST','PATCH'].includes(method)) return reply({},405);
    if (method!=='GET' && (request.headers.get('Origin')!==url.origin || request.headers.get('Content-Type')!=='application/json')) return reply({},403);
    if (method!=='POST' && !await authorized(request,env)) return reply({},401);

    if (method==='GET') {
      const speaker = url.searchParams.get('speaker') || '';
      const state = url.searchParams.get('state') || 'pending';
      const rows = await env.DB.prepare(`
        SELECT q.id,q.speaker,q.question,q.created,coalesce(sum(v.value),0) score
        FROM questions q LEFT JOIN moderation m ON q.id=m.id LEFT JOIN votes v ON q.id=v.id
        WHERE (?='' OR q.speaker=?) AND coalesce(m.state,CASE WHEN q.answered THEN 'hidden' ELSE 'pending' END)=?
        GROUP BY q.id ORDER BY score DESC,q.created DESC LIMIT 200
      `).bind(speaker,speaker,state).all();
      return reply(rows.results);
    }

    if (Number(request.headers.get('Content-Length') ?? Infinity)>4096) return reply({},413);
    const body = await request.json().catch(()=>null);
    if (!validId(body?.id)) return reply({},400);
    if (method==='PATCH') {
      if (!states.includes(body.state)) return reply({},400);
      const result = await env.DB.prepare(`
        INSERT INTO moderation(id,state) SELECT id,? FROM questions WHERE id=?
        ON CONFLICT(id) DO UPDATE SET state=excluded.state
      `).bind(body.state,body.id).run();
      return result.meta.changes ? reply({ok:true}) : reply({},404);
    }

    if (voting) {
      const voter = request.headers.get('Cookie')?.match(/(?:^|; *)qa_voter=([^;]+)/)?.[1];
      if (!validId(voter) || ![-1,0,1].includes(body.value)) return reply({},400);
      if (!(await env.LIMIT.limit({key:'vote:'+voter})).success) return reply({},429);
      const result = body.value===0
        ? await env.DB.prepare("DELETE FROM votes WHERE id=? AND voter=? AND id IN (SELECT id FROM moderation WHERE state='approved')").bind(body.id,voter).run()
        : await env.DB.prepare(`
            INSERT INTO votes(id,voter,value) SELECT id,?,? FROM moderation WHERE id=? AND state='approved'
            ON CONFLICT(id,voter) DO UPDATE SET value=excluded.value
          `).bind(voter,body.value,body.id).run();
      return result.meta.changes ? reply({ok:true}) : reply({},409);
    }
    const {speaker,question} = body;
    if (typeof speaker !== 'string' || !Object.hasOwn(speakers,speaker) || typeof question !== 'string' || !question.trim() || question.length > 400) return reply({},400);
    const {success} = await env.LIMIT.limit({key: request.headers.get('CF-Connecting-IP') || 'local'});
    if (!success) return reply({},429);
    await env.DB.prepare('INSERT INTO questions (id,speaker,question,created) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(body.id,speaker,question.trim(),Date.now()).run();
    return reply({ok:true},201);
  }
};
