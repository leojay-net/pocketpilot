const STAGE_STYLE = `
*{box-sizing:border-box}
body{margin:0;width:1280px;height:720px;background:#f7f6f3;color:#1a1916;font-family:'Inter Variable',sans-serif;overflow:hidden;position:relative}
.scene{position:absolute;inset:0;display:none;padding:130px 120px;background:#f7f6f3;z-index:50;pointer-events:none}
.scene.active{display:block;animation:enter 500ms cubic-bezier(.22,1,.36,1)}
@keyframes enter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.scene.active{animation:none}}
h1{margin:0 0 24px;font:600 58px/1.1 'Space Grotesk Variable',sans-serif;letter-spacing:-.02em;max-width:980px}
p.lede{margin:0;font:400 26px/1.5 'Inter Variable',sans-serif;color:#47443d;max-width:900px}
.chips{display:flex;gap:16px;align-items:center;margin-top:48px;flex-wrap:wrap}
.chip{padding:14px 22px;border:1.5px solid #dfdcd4;border-radius:12px;background:#fff;font:500 21px 'JetBrains Mono',monospace;white-space:nowrap}
.chip.key{border-color:#0f766e;color:#0b5a54;background:#e4f1ef}
.arrow{color:#77736a;font-size:24px}
.brand{display:flex;align-items:center;gap:22px;margin-bottom:36px}
.brand span{font:600 64px 'Space Grotesk Variable',sans-serif;letter-spacing:-.02em}
.url{margin-top:36px;font:500 24px 'JetBrains Mono',monospace;color:#0b5a54}
#phone{position:absolute;left:78px;top:22px;width:410px;height:612px;border:8px solid #1a1916;border-radius:38px;overflow:hidden;background:#f7f6f3}
#phone iframe{width:394px;height:596px;border:0;display:block}
#panel{position:absolute;left:540px;top:22px;width:662px;height:612px;background:#fff;border:1px solid #dfdcd4;border-radius:24px;padding:26px 30px;overflow:hidden}
#panel h2{margin:0 0 4px;font:600 28px 'Space Grotesk Variable',sans-serif;letter-spacing:-.01em}
#panel .sub{margin:0 0 18px;font:400 16px/1.4 'Inter Variable',sans-serif;color:#77736a}
.row{display:grid;grid-template-columns:34px 1fr auto;gap:14px;padding:12px 0;border-top:1px solid #efede8;animation:enter 420ms cubic-bezier(.22,1,.36,1)}
.row .n{width:34px;height:34px;border-radius:50%;background:#e4f1ef;color:#0b5a54;display:grid;place-items:center;font:600 16px 'Space Grotesk Variable',sans-serif}
.row .n.skip{background:#fdecea;color:#b42318}
.row .t{font:600 17px 'Space Grotesk Variable',sans-serif}
.row .d{font:400 14px/1.4 'Inter Variable',sans-serif;color:#47443d}
.row .h{font:500 13px 'JetBrains Mono',monospace;color:#0b5a54}
.row .tm{font:500 13px 'JetBrains Mono',monospace;color:#77736a;text-align:right;white-space:nowrap}
.net{display:inline-block;margin-right:8px;padding:1px 8px;border-radius:999px;background:#efede8;font:600 12px 'Inter Variable',sans-serif;color:#47443d}
.net.lasna{background:#0f766e;color:#fff}
.note{margin-top:14px;padding:12px 14px;border-radius:12px;background:#e4f1ef;color:#0b5a54;font:500 16px/1.4 'Inter Variable',sans-serif;animation:enter 420ms}
#demo-caption{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);width:1160px;padding:10px 22px;border-radius:12px;background:rgba(26,25,22,.92);color:#fff;font:500 17px/1.4 'Inter Variable',sans-serif;text-align:center;z-index:100;pointer-events:none}
`;

const MARK = `<svg width="76" height="76" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="#0f766e"/><path d="M7.5 15v6a3.5 3.5 0 0 0 3.5 3.5h10a3.5 3.5 0 0 0 3.5-3.5v-6" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 18.5L23 8.5M15.5 8.5H23V16" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function buildStagePage(fontDirectoryUrl, appUrl, shortAppUrl) {
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:'Space Grotesk Variable';src:url('${fontDirectoryUrl}-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2');font-weight:300 700}
@font-face{font-family:'Inter Variable';src:url('${fontDirectoryUrl}-variable/inter/files/inter-latin-wght-normal.woff2');font-weight:100 900}
@font-face{font-family:'JetBrains Mono';src:url('${fontDirectoryUrl}/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2');font-weight:500}
${STAGE_STYLE}</style>
<div id="phone"><iframe id="app" src="${appUrl}" title="Pocketpilot"></iframe></div>
<div id="panel"><h2 id="panel-title"></h2><p class="sub" id="panel-sub"></p><div id="rows"></div></div>
<div class="scene" id="scene-0"><h1>Money that moves on a schedule still needs you.</h1><p class="lede">Rent. A subscription. A share of every payment into savings. Do it by hand and forget, or hand a bot your keys.</p><div class="chips"><div class="chip">by hand</div><div class="chip">or a bot with your keys</div></div></div>
<div class="scene" id="scene-1"><h1>A smart contract cannot wake itself up.</h1><p class="lede">Something has to watch the chain and press the button. That is a server somebody runs and a key somebody holds.</p></div>
<div class="scene" id="scene-2"><h1>Say it in a sentence. The network keeps doing it.</h1><p class="lede">A model writes the rule. A vault enforces the cap. A reactive contract orders every payment.</p><div class="chips"><div class="chip">sentence</div><span class="arrow">&rarr;</span><div class="chip">rule card</div><span class="arrow">&rarr;</span><div class="chip">vault</div><span class="arrow">&rarr;</span><div class="chip key">reactor</div><span class="arrow">&rarr;</span><div class="chip">payment</div></div></div>
<div class="scene" id="scene-3"><div class="brand">${MARK}<span>Pocketpilot</span></div><h1>Rules you write in a sentence. Limits you sign.</h1><p class="lede">Reactive Network keeps them running. Foundry, Next.js and a Vultr hosted model.</p><div class="url">${shortAppUrl}</div><div class="url" style="margin-top:12px">github.com/leojay-net/pocketpilot</div></div>
<div id="demo-caption"></div>
<script>
window.setCaption=function(text){document.getElementById('demo-caption').textContent=text};
window.playScene=function(index){document.querySelectorAll('.scene').forEach(function(scene){scene.classList.remove('active')});if(index!==null){document.getElementById('scene-'+index).classList.add('active')}};
window.panelReset=function(title,subtitle){document.getElementById('panel-title').textContent=title;document.getElementById('panel-sub').textContent=subtitle;document.getElementById('rows').innerHTML=''};
window.panelRow=function(row){
  var container=document.getElementById('rows');
  var element=document.createElement('div');element.className='row';
  var number=container.querySelectorAll('.row').length+1;
  var network=row.network==='lasna'?'<span class="net lasna">Reactive Lasna</span>':'<span class="net">Base Sepolia</span>';
  element.innerHTML='<div class="n'+(row.skipped?' skip':'')+'">'+number+'</div><div><div class="t">'+row.title+'</div><div class="d">'+network+row.detail+'</div><div class="h">'+row.hash+'</div></div><div class="tm">'+row.time+'</div>';
  container.appendChild(element);
};
window.panelNote=function(text){var note=document.createElement('div');note.className='note';note.textContent=text;document.getElementById('rows').appendChild(note)};
</script>`;
}
