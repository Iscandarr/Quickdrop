// QuickDrop: no dependencies, no login. Files live in memory and vanish after 1/3/5 min.
const http = require("http");
// Served under a sub-path. Change with BASE_PATH env var (use "" for the domain root).
const BASE = (process.env.BASE_PATH ?? "/ontime").replace(/\/$/, "");
const MAX = 50 * 1024 * 1024; // 50 MB per file
const MAX_TOTAL = 300 * 1024 * 1024; // total memory cap
const store = new Map(); // code -> {name,type,buf,exp,timer}
let total = 0;
const hits = new Map(); // ip -> {n,reset} for lookup rate limit

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>QuickDrop</title>
<style>
:root{--bg:#f6f7f9;--card:#fff;--text:#14171c;--muted:#6a7280;--ac:#4f46e5;--act:#fff;--bd:#e1e4ea;--ok:#15803d;--er:#b91c1c}
@media(prefers-color-scheme:dark){:root{--bg:#101216;--card:#1a1d23;--text:#eceef2;--muted:#9aa1ad;--ac:#818cf8;--act:#0b0c10;--bd:#2b3038;--ok:#4ade80;--er:#f87171;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,sans-serif}
main{max-width:520px;margin:0 auto;padding:20px 16px 40px}h1{margin:8px 0 2px;font-size:24px}.sub{color:var(--muted);margin:0 0 18px}
.tabs{display:flex;gap:8px;margin-bottom:14px}.tabs button{flex:1;padding:12px;border-radius:12px;border:1px solid var(--bd);background:var(--card);color:var(--text);font:inherit;font-weight:600}
.tabs button.on{background:var(--ac);color:var(--act);border-color:var(--ac)}
.card{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:18px}
.drop{display:block;border:2px dashed var(--bd);border-radius:14px;padding:26px 12px;text-align:center;color:var(--muted);cursor:pointer}
input[type=file]{display:none}.row{display:flex;gap:8px;margin:14px 0}
.row button{flex:1;padding:10px;border-radius:10px;border:1px solid var(--bd);background:var(--bg);color:var(--text);font:inherit}
.row button.on{border-color:var(--ac);outline:2px solid var(--ac)}
.go{width:100%;padding:14px;border:0;border-radius:12px;background:var(--ac);color:var(--act);font:inherit;font-weight:700;font-size:17px}.go:disabled{opacity:.5}
.code{font-size:52px;font-weight:800;letter-spacing:.12em;text-align:center;margin:6px 0}
#ci{width:100%;font-size:38px;text-align:center;letter-spacing:.2em;padding:12px;border-radius:12px;border:1px solid var(--bd);background:var(--bg);color:var(--text);margin-bottom:12px}
.msg{margin-top:12px;min-height:22px}.ok{color:var(--ok)}.er{color:var(--er)}.hide{display:none}.c{text-align:center}.m{color:var(--muted)}
</style></head><body><main>
<h1>QuickDrop</h1><p class="sub">Send a file here, receive it anywhere with a 5-digit code.</p>
<div class="tabs"><button id="tu" class="on">Send</button><button id="td">Receive</button></div>
<section id="up" class="card">
<label class="drop" for="f"><b id="fn">Tap to choose a file</b><br><span id="fm">Up to 50 MB</span></label><input type="file" id="f">
<div class="m" style="margin-top:14px">Keep it for</div>
<div class="row" id="mins"><button data-m="1">1 min</button><button data-m="3">3 min</button><button data-m="5" class="on">5 min</button></div>
<button class="go" id="s" disabled>Upload</button><div class="msg" id="um"></div>
<div id="r" class="hide c"><div class="m">Your code</div><div class="code" id="co"></div><div class="m">Expires in <b id="lf"></b></div></div>
</section>
<section id="dn" class="card hide"><input id="ci" inputmode="numeric" maxlength="5" placeholder="00000" autocomplete="off">
<button class="go" id="g" disabled>Download</button><div class="msg" id="dm"></div></section>
</main><script>
const $=i=>document.getElementById(i);const B="__BASE__";let mins=5,file=null,tm;
const say=(e,t,c)=>{e.textContent=t;e.className="msg "+(c||"")};
const tab=u=>{$("up").classList.toggle("hide",!u);$("dn").classList.toggle("hide",u);$("tu").classList.toggle("on",u);$("td").classList.toggle("on",!u)};
$("tu").onclick=()=>tab(1);$("td").onclick=()=>tab(0);
document.querySelectorAll("#mins button").forEach(b=>b.onclick=()=>{mins=+b.dataset.m;document.querySelectorAll("#mins button").forEach(x=>x.classList.toggle("on",x===b))});
$("f").onchange=e=>{file=e.target.files[0]||null;if(file){$("fn").textContent=file.name;$("fm").textContent=(file.size/1048576).toFixed(1)+" MB"}$("s").disabled=!file};
$("s").onclick=async()=>{if(!file)return;$("s").disabled=true;$("r").classList.add("hide");say($("um"),"Uploading…");
 try{const r=await fetch(B+"/up?m="+mins+"&name="+encodeURIComponent(file.name),{method:"POST",headers:{"Content-Type":file.type||"application/octet-stream"},body:file});
  const j=await r.json();if(!r.ok)throw new Error(j.error||"Upload failed");
  say($("um"),"Uploaded.","ok");$("co").textContent=j.code;$("r").classList.remove("hide");clearInterval(tm);
  const tick=()=>{const s=Math.max(0,Math.round((j.exp-Date.now())/1000));$("lf").textContent=Math.floor(s/60)+":"+String(s%60).padStart(2,"0");if(!s){clearInterval(tm);$("r").classList.add("hide");say($("um"),"Expired and removed.")}};
  tick();tm=setInterval(tick,1000)}catch(e){say($("um"),e.message,"er")}
 $("s").disabled=false};
$("ci").oninput=function(){this.value=this.value.replace(/\\D/g,""").slice(0,5);$("g").disabled=this.value.length!==5};
$("g").onclick=async()=>{const c=$("ci").value;say($("dm"),"Looking up…");
 try{const r=await fetch(B+"/info/"+c);const j=await r.json();if(!r.ok)throw new Error(j.error);
  say($("dm"),"Downloading “"+j.name+"”…","ok");location.href=B+"/f/"+c;setTimeout(()=>say($("dm"),"Done: "+j.name,"ok"),1200)}catch(e){say($("dm"),e.message,"er")}};
</script></body></html>`;

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const drop = (c) => { const e = store.get(c); if (e) { clearTimeout(e.timer); total -= e.buf.length; store.delete(c); } };
function limited(req) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  const now = Date.now(); let h = hits.get(ip);
  if (!h || h.reset < now) h = { n: 0, reset: now + 60000 };
  h.n++; hits.set(ip, h); return h.n > 30; // 30 lookups/min/IP
}

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let path = u.pathname;
  if (BASE) {
    if (path === BASE) { res.writeHead(301, { Location: BASE + "/" }); return res.end(); }
    if (path.startsWith(BASE + "/")) path = path.slice(BASE.length);
  }
  if (req.method === "GET" && path === "/") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(PAGE.replace("__BASE__", BASE)); }

  if (req.method === "POST" && path === "/up") {
    const m = [1, 3, 5].includes(+u.searchParams.get("m")) ? +u.searchParams.get("m") : 5;
    const name = (u.searchParams.get("name") || "file").replace(/[\\/\r\n"]/g, "_").slice(0, 150);
    const chunks = []; let size = 0, dead = false;
    req.on("data", (d) => { size += d.length; if (size > MAX && !dead) { dead = true; json(res, 413, { error: "File is over 50 MB." }); req.destroy(); } else if (!dead) chunks.push(d); });
    req.on("end", () => {
      if (dead) return;
      if (total + size > MAX_TOTAL) return json(res, 503, { error: "Server is full, try again in a minute." });
      let code, tries = 0;
      do { code = String(Math.floor(Math.random() * 100000)).padStart(5, "0"); } while (store.has(code) && ++tries < 50);
      if (store.has(code)) return json(res, 503, { error: "No free codes right now." });
      const exp = Date.now() + m * 60000, buf = Buffer.concat(chunks);
      total += buf.length;
      store.set(code, { name, type: req.headers["content-type"] || "application/octet-stream", buf, exp, timer: setTimeout(() => drop(code), m * 60000) });
      json(res, 200, { code, exp });
    });
    return;
  }

  const mi = path.match(/^\/(info|f)\/(\d{5})$/);
  if (req.method === "GET" && mi) {
    if (limited(req)) return json(res, 429, { error: "Too many tries. Wait a minute." });
    const e = store.get(mi[2]);
    if (!e || e.exp < Date.now()) return json(res, 404, { error: "No file with that code (or it expired)." });
    if (mi[1] === "info") return json(res, 200, { name: e.name, size: e.buf.length });
    res.writeHead(200, { "Content-Type": e.type, "Content-Length": e.buf.length, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(e.name)}` });
    return res.end(e.buf);
  }
  json(res, 404, { error: "Not found" });
}).listen(process.env.PORT || 3000, () => console.log("QuickDrop running"));
