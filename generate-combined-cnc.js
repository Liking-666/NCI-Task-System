const fs = require('fs');
const path = require('path');
const vm = require('vm');

const baseDir = 'C:\\Users\\Liking\\Desktop\\新建文件夹';
const files = ['数控选择题刷.html', '判断题刷.html', '填空题刷.html'];
const explanationsPath = path.join(baseDir, 'cnc-explanations.js');
const explanations = fs.existsSync(explanationsPath) ? require(explanationsPath) : {};

function extractQuestions(fileName) {
  const html = fs.readFileSync(path.join(baseDir, fileName), 'utf8');
  const match = html.match(/const\s+questions\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  if (!match) throw new Error('未找到题库: ' + fileName);
  return vm.runInNewContext(match[1]);
}

function inferType(items) {
  const first = items[0];
  if (Array.isArray(first.options)) return 'choice';
  if (Array.isArray(first.answers)) return 'fill';
  if (typeof first.answer === 'boolean') return 'judge';
  throw new Error('未知题型');
}

function memoryFor(type, answerText) {
  if (type === 'choice') return '记住本题关键词，答案选：' + answerText + '。';
  if (type === 'judge') return '这句话判定为：' + answerText + '。';
  return '本题空格答案顺序：' + answerText + '。';
}

function explanationFor(type, answerText) {
  if (type === 'choice') return '本题正确答案是 ' + answerText + '。复习时重点抓题干中的限定词和易混淆概念，别只背选项字母。';
  if (type === 'judge') return '本题判断结果是“' + answerText + '”。复习时把题干中的绝对化表述、单位、方向、补偿关系和 G/M 指令作用作为辨别重点。';
  return '本题正确答案为：' + answerText + '。填空题重点是按顺序记忆术语，考试时先写最标准的教材表述。';
}

function applyExplanation(q) {
  const item = explanations[q.id];
  if (!item) return q;
  return { ...q, memory: item.memory || q.memory, explanation: item.explanation || q.explanation, uncertain: Boolean(item.uncertain) };
}

function normalize(type, q, i) {
  const number = i + 1;
  if (type === 'choice') {
    const title = q.question || q.transition || q.text || '';
    const answerText = q.options[q.answer] || String(q.answer);
    return applyExplanation({ id: 'choice-' + number, number, type, title, options: q.options, answer: q.answer, answerText, memory: memoryFor(type, answerText), explanation: explanationFor(type, answerText) });
  }
  if (type === 'judge') {
    const answerText = q.answer ? '正确' : '错误';
    return applyExplanation({ id: 'judge-' + number, number, type, title: q.text, answer: q.answer, answerText, memory: memoryFor(type, answerText), explanation: explanationFor(type, answerText) });
  }
  const answerText = q.answers.join('；');
  return applyExplanation({ id: 'fill-' + number, number, type, title: q.text, answers: q.answers, answerText, memory: memoryFor(type, answerText), explanation: explanationFor(type, answerText) });
}

const loaded = files.map(file => {
  const raw = extractQuestions(file);
  const type = inferType(raw);
  return { type, questions: raw.map((q, i) => normalize(type, q, i)) };
});

const codeQuestions = [
  { id:'code-1', number:1, type:'code', title:'G00 的含义是什么？', answerText:'快速定位', memory:'G00 = 快速走位，不加工；速度通常不由 F 指令决定。', explanation:'G00 用于刀具或工作台快速移动到目标位置，常用于靠近工件前或退刀后的空行程移动。它强调定位效率，不用于切削进给。' },
  { id:'code-2', number:2, type:'code', title:'G01 的含义是什么？', answerText:'直线插补', memory:'G01 = 按 F 指定进给速度走直线，可切削。', explanation:'G01 用于刀具沿直线轨迹进行插补运动，通常配合 F 指令指定进给速度，是最常见的切削加工指令之一。' },
  { id:'code-3', number:3, type:'code', title:'G02 / G03 分别表示什么？', answerText:'G02 顺时针圆弧插补；G03 逆时针圆弧插补', memory:'02 顺，03 逆；判断方向要看当前加工平面。', explanation:'G02 和 G03 用于圆弧插补。圆弧方向要结合当前加工平面判断，考试常与 G17/G18/G19 和 R 正负混在一起考。' },
  { id:'code-4', number:4, type:'code-judge', title:'程序段 G02 X20 Y20 R-10 F100 中，R 为负通常表示圆心角大于 180°。', answer:true, answerText:'正确', memory:'R 正小圆弧，R 负大圆弧。', explanation:'用 R 指定圆弧时，通常 R>0 表示圆心角小于 180°，R<0 表示圆心角大于 180°。整圆一般不能只用 R 编程。' },
  { id:'code-5', number:5, type:'code', title:'拆解程序段：N70 G00 G54 G90 X100.0 Z80.0', answerText:'G00 快速定位；G54 工件坐标系；G90 绝对坐标；X/Z 为目标坐标。', memory:'G00 快走，G54 坐标系，G90 绝对编程。', explanation:'该程序段表示在 G54 工件坐标系下，采用绝对坐标编程方式，快速移动到 X100.0、Z80.0 的位置。' },
  { id:'code-6', number:6, type:'code', title:'M00 / M01 / M30 的区别是什么？', answerText:'M00 无条件暂停；M01 选择暂停；M30 程序结束并返回开头。', memory:'00 必停，01 选停，30 结束回头。', explanation:'M00 执行到就暂停；M01 只有选择停止开关打开时才暂停；M30 表示程序结束，并通常返回程序开头。' }
].map(applyExplanation);

const bank = {
  choice: loaded.find(x => x.type === 'choice').questions,
  judge: loaded.find(x => x.type === 'judge').questions,
  fill: loaded.find(x => x.type === 'fill').questions,
  code: codeQuestions
};

const allQuestionIds = [].concat(bank.choice, bank.judge, bank.fill, bank.code).map(q => q.id);
const coveredIds = allQuestionIds.filter(id => explanations[id]?.memory && explanations[id]?.explanation);
const missingIds = allQuestionIds.filter(id => !coveredIds.includes(id));
const uncertainIds = allQuestionIds.filter(id => explanations[id]?.uncertain);

const appScript = String.raw`
const BANK = __BANK__;
const TYPE_LABELS = { choice:'选择题', judge:'判断题', fill:'填空题', code:'代码专项' };
const STORAGE_KEY = 'cnc_combined_exam_v1';
let state = loadState();
let currentType = 'choice';
let mixedQuestions = [];
function loadState(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY))||{answers:{},wrong:[]}}catch{return{answers:{},wrong:[]}}}
function saveState(){localStorage.setItem(STORAGE_KEY,JSON.stringify(state));updateGlobalStats()}
function allQuestions(){return [].concat(BANK.choice,BANK.judge,BANK.fill,BANK.code)}
function questionsForCurrentType(){return currentType==='mixed'?mixedQuestions:BANK[currentType]}
function h(v){return String(v??'').replace(/[&<>"']/g,function(s){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]})}
function norm(v){return String(v||'').trim().replace(/\s+/g,'').toLowerCase()}
function labelType(q){return q.id.startsWith('code-')?'code':q.type}
function switchView(view,options={}){document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===view));document.getElementById('home-view').classList.toggle('hidden',view!=='home');document.getElementById('practice-view').classList.toggle('hidden',!['choice','judge','fill','code','mixed'].includes(view));document.getElementById('wrong-view').classList.toggle('hidden',view!=='wrong');document.getElementById('memory-view').classList.toggle('hidden',view!=='memory');if(['choice','judge','fill','code','mixed'].includes(view)){currentType=view;document.getElementById('practice-filter').value=options.filter||'all';renderPractice()}if(view==='wrong')renderWrongList();if(view==='memory')renderMemoryList();if(view==='home')updateGlobalStats()}
function renderPractice(){renderDropdown();const c=document.getElementById('question-list');const f=document.getElementById('practice-filter').value;const qs=questionsForCurrentType().filter(q=>f==='unanswered'?!state.answers[q.id]:f==='wrong'?state.wrong.includes(q.id):true);c.innerHTML=qs.length?qs.map(renderQuestionCard).join(''):'<div class="empty-state">没有符合条件的题。</div>';qs.forEach(restoreQuestionState);updatePracticeProgress()}
function renderDropdown(){const s=document.getElementById('question-selector');s.innerHTML='<option value="" disabled selected>选择题号跳转...</option>'+questionsForCurrentType().map(q=>'<option value="'+q.id+'">'+TYPE_LABELS[labelType(q)]+' 第 '+q.number+' 题</option>').join('')}
function renderQuestionCard(q){if(q.type==='choice')return renderChoiceCard(q);if(q.type==='judge')return renderJudgeCard(q);if(q.type==='fill')return renderFillCard(q);return renderCodeCard(q)}
function renderChoiceCard(q){return '<article class="question-card" id="q-card-'+q.id+'"><div class="question-title"><span class="q-number">'+q.number+'</span><div>'+h(q.title)+' <span class="type-badge">选择题</span></div></div><div class="options">'+q.options.map((o,i)=>'<button class="option q-'+q.id+'-option" onclick="submitChoice(\''+q.id+'\','+i+')">'+h(o)+'</button>').join('')+'</div>'+renderResultBox(q)+'</article>'}
function renderJudgeCard(q){return '<article class="question-card" id="q-card-'+q.id+'"><div class="question-title"><span class="q-number">'+q.number+'</span><div>'+h(q.title)+' <span class="type-badge">判断题</span></div></div><div class="tf-actions"><button class="tf-btn true q-'+q.id+'-tf" onclick="submitJudge(\''+q.id+'\',true)">正确</button><button class="tf-btn false q-'+q.id+'-tf" onclick="submitJudge(\''+q.id+'\',false)">错误</button></div>'+renderResultBox(q)+'</article>'}
function renderFillCard(q){const input=h(q.title).replace(/\{(\d+)\}/g,function(_,idx){return '<input class="fill-input q-'+q.id+'-input" data-slot="'+idx+'" placeholder="空'+(Number(idx)+1)+'">'});return '<article class="question-card" id="q-card-'+q.id+'"><div class="question-title"><span class="q-number">'+q.number+'</span><div class="fill-text">'+input+' <span class="type-badge">填空题</span></div></div><div class="card-actions" id="actions-'+q.id+'"><button class="btn btn-primary" onclick="submitFill(\''+q.id+'\')">核对答案</button></div>'+renderResultBox(q)+'</article>'}
function renderCodeCard(q){const judge=q.type==='code-judge';const action=judge?'<div class="tf-actions"><button class="tf-btn true q-'+q.id+'-tf" onclick="submitCodeJudge(\''+q.id+'\',true)">正确</button><button class="tf-btn false q-'+q.id+'-tf" onclick="submitCodeJudge(\''+q.id+'\',false)">错误</button></div>':'<button class="btn btn-primary" onclick="showCodeAnswer(\''+q.id+'\')">显示答案</button><div class="code-answer" id="code-answer-'+q.id+'"><strong>答案：</strong>'+h(q.answerText)+'</div>';return '<article class="question-card" id="q-card-'+q.id+'"><div class="question-title"><span class="q-number">'+q.number+'</span><div>'+h(q.title)+' <span class="type-badge">代码专项</span></div></div>'+action+renderResultBox(q)+'</article>'}
function renderResultBox(q){return '<div class="result-box" id="result-'+q.id+'"><div class="result-head"><span class="result-status" id="status-'+q.id+'"></span><div class="explain-tabs"><button class="explain-tab active" id="memory-tab-'+q.id+'" onclick="showExplanationMode(\''+q.id+'\',\'memory\')">考前速记</button><button class="explain-tab" id="detail-tab-'+q.id+'" onclick="showExplanationMode(\''+q.id+'\',\'detail\')">详细解析</button></div></div><div class="result-content"><div class="answer-line" id="answer-'+q.id+'"></div><div id="explain-content-'+q.id+'"></div></div></div>'}
function findQuestion(id){return allQuestions().find(q=>q.id===id)}
function submitChoice(id,selected){const q=findQuestion(id);if(state.answers[id])return;recordAnswer(q,{selected,isCorrect:selected===q.answer})}
function submitJudge(id,selected){const q=findQuestion(id);if(state.answers[id])return;recordAnswer(q,{selected,isCorrect:selected===q.answer})}
function submitCodeJudge(id,selected){submitJudge(id,selected)}
function submitFill(id){const q=findQuestion(id);if(state.answers[id])return;const inputs=Array.from(document.querySelectorAll('.q-'+id+'-input'));const values=inputs.map(i=>i.value.trim());const isCorrect=q.answers.every((a,i)=>norm(values[i])===norm(a));recordAnswer(q,{values,isCorrect})}
function showCodeAnswer(id){const q=findQuestion(id);const box=document.getElementById('code-answer-'+id);if(box)box.classList.add('show');if(!state.answers[id])recordAnswer(q,{revealed:true,isCorrect:true})}
function recordAnswer(q,a){state.answers[q.id]=a;if(!a.isCorrect&&!state.wrong.includes(q.id))state.wrong.push(q.id);if(a.isCorrect)state.wrong=state.wrong.filter(id=>id!==q.id);saveState();restoreQuestionState(q);updatePracticeProgress()}
function restoreQuestionState(q){const a=state.answers[q.id];if(!a)return;const card=document.getElementById('q-card-'+q.id);if(!card)return;card.classList.add(a.isCorrect?'correct':'wrong');if(q.type==='choice'){document.querySelectorAll('.q-'+q.id+'-option').forEach((b,i)=>{b.disabled=true;if(i===q.answer)b.classList.add('correct-option');if(i===a.selected&&i!==q.answer)b.classList.add('wrong-option')})}else if(q.type==='judge'||q.type==='code-judge'){document.querySelectorAll('.q-'+q.id+'-tf').forEach((b,i)=>{const val=i===0;b.disabled=true;if(val===a.selected&&a.isCorrect)b.classList.add('selected-correct');if(val===a.selected&&!a.isCorrect)b.classList.add('selected-wrong');if(val===q.answer&&!a.isCorrect)b.classList.add('selected-correct')})}else if(q.type==='fill'){const inputs=Array.from(document.querySelectorAll('.q-'+q.id+'-input'));inputs.forEach((input,i)=>{input.value=a.values?.[i]||'';input.disabled=true;input.classList.add(norm(input.value)===norm(q.answers[i])?'correct-input':'wrong-input')});document.getElementById('actions-'+q.id)?.classList.add('hidden')}else{document.getElementById('code-answer-'+q.id)?.classList.add('show')}showResult(q,a.isCorrect)}
function showResult(q,ok){document.getElementById('result-'+q.id).classList.add('show');const s=document.getElementById('status-'+q.id);s.textContent=ok?'回答正确':'回答错误';s.className='result-status '+(ok?'ok':'no');document.getElementById('answer-'+q.id).textContent='正确答案：'+q.answerText;showExplanationMode(q.id,'memory')}
function showExplanationMode(id,mode){const q=findQuestion(id);document.getElementById('memory-tab-'+id).classList.toggle('active',mode==='memory');document.getElementById('detail-tab-'+id).classList.toggle('active',mode==='detail');document.getElementById('explain-content-'+id).textContent=mode==='memory'?q.memory:q.explanation}
function updatePracticeProgress(){const qs=questionsForCurrentType();document.getElementById('answered-progress').textContent=qs.filter(q=>state.answers[q.id]).length;document.getElementById('total-progress').textContent=qs.length}
function updateGlobalStats(){const rows=['choice','judge','fill','code'].map(type=>{const total=BANK[type].length;const answered=BANK[type].filter(q=>state.answers[q.id]).length;const pct=total?Math.round(answered/total*100):0;return '<div class="progress-row"><span>'+TYPE_LABELS[type]+'</span><div class="bar"><i style="width:'+pct+'%"></i></div><strong>'+answered+'/'+total+'</strong></div>'});rows.push('<div class="progress-row"><span>错题数</span><div class="bar"><i style="width:'+Math.min(state.wrong.length*8,100)+'%;background:var(--danger)"></i></div><strong>'+state.wrong.length+'</strong></div>');document.getElementById('home-progress').innerHTML=rows.join('');document.getElementById('nav-wrong-count').textContent=state.wrong.length}
function scrollToQuestion(id){if(!id)return;const el=document.getElementById('q-card-'+id);if(el){el.scrollIntoView({behavior:'smooth'});document.querySelectorAll('.question-card').forEach(c=>c.classList.remove('highlight'));el.classList.add('highlight')}}
function resetCurrentAnswers(){const qs=questionsForCurrentType();if(!qs.some(q=>state.answers[q.id])){alert('当前题型还没有作答记录。');return}if(!confirm('确定清空当前题型的作答记录吗？错题本中对应题也会移除，方便重新刷。'))return;qs.forEach(q=>{delete state.answers[q.id];state.wrong=state.wrong.filter(id=>id!==q.id)});saveState();renderPractice()}
function renderWrongList(){const c=document.getElementById('wrong-list');if(!state.wrong.length){c.innerHTML='<div class="empty-state">目前没有错题，别自满，去随机混合刷。</div>';return}c.innerHTML=state.wrong.map(id=>{const q=findQuestion(id);if(!q)return'';return '<div class="wrong-item" onclick="redoWrongQuestion(\''+q.id+'\')"><div><strong>'+TYPE_LABELS[labelType(q)]+' 第 '+q.number+' 题</strong><div>'+h(String(q.title).replace(/\{\d+\}/g,'____')).slice(0,90)+'</div><small>正确答案：'+h(q.answerText)+'</small></div><span class="btn btn-outline">重做</span></div>'}).join('')}
function redoWrongQuestion(id){const q=findQuestion(id);delete state.answers[id];state.wrong=state.wrong.filter(x=>x!==id);saveState();switchView(labelType(q));setTimeout(()=>scrollToQuestion(id),80)}
function clearWrongQuestions(){if(!state.wrong.length){alert('错题本已经是空的。');return}if(!confirm('确定清空全部错题记录吗？'))return;state.wrong=[];saveState();renderWrongList()}
function renderMemoryList(){const type=document.getElementById('memory-filter').value;const qs=allQuestions().filter(q=>type==='all'||labelType(q)===type);document.getElementById('memory-list').innerHTML=qs.map(q=>'<div class="memory-card"><strong>'+TYPE_LABELS[labelType(q)]+' 第 '+q.number+' 题</strong><p>'+h(q.memory)+'</p></div>').join('')}
function startWrongSprint(){if(!state.wrong.length){alert('现在没有错题，直接进随机混合刷题。');startMixedMode();return}switchView('wrong')}
function startMixedMode(){mixedQuestions=[].concat(BANK.choice,BANK.judge,BANK.fill).sort(()=>Math.random()-.5).slice(0,30);switchView('mixed')}
document.addEventListener('keydown',e=>{if(e.key!=='Enter'||!document.activeElement.classList.contains('fill-input'))return;const input=document.activeElement;const cls=Array.from(input.classList).find(c=>c.endsWith('-input')&&c.startsWith('q-fill-'));if(!cls)return;const id=cls.replace('q-','').replace('-input','');const inputs=Array.from(document.querySelectorAll('.'+cls));const idx=inputs.indexOf(input);if(idx<inputs.length-1)inputs[idx+1].focus();else submitFill(id)});
updateGlobalStats();
`;

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>数控技术综合刷题系统</title>
<style>
:root{--primary:#2563eb;--primary-dark:#1e40af;--success:#16a34a;--success-bg:#ecfdf5;--danger:#dc2626;--danger-bg:#fef2f2;--warn:#f59e0b;--warn-bg:#fffbeb;--bg:#f1f5f9;--card:#fff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--shadow:0 10px 25px rgba(15,23,42,.08)}*{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI','Microsoft YaHei','PingFang SC',sans-serif}body{background:var(--bg);color:var(--text);line-height:1.65;padding-bottom:48px}button,input,select{font:inherit}.navbar{position:sticky;top:0;z-index:100;background:linear-gradient(135deg,#0f172a,#2563eb);color:#fff;box-shadow:var(--shadow)}.nav-inner{max-width:1120px;margin:0 auto;padding:16px;display:flex;justify-content:space-between;gap:16px;align-items:center;flex-wrap:wrap}.brand h1{font-size:22px;line-height:1.2}.brand p{font-size:13px;opacity:.82;margin-top:4px}.tabs{display:flex;gap:8px;flex-wrap:wrap}.tab{border:1px solid rgba(255,255,255,.28);color:#fff;background:rgba(255,255,255,.12);border-radius:999px;padding:8px 14px;cursor:pointer;transition:.2s}.tab:hover,.tab.active{background:#fff;color:#1e3a8a;font-weight:700}.container{max-width:1120px;margin:20px auto;padding:0 16px}.home-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:18px}.hero,.panel,.question-card,.wrong-item,.memory-card{background:var(--card);border:1px solid var(--border);border-radius:18px;box-shadow:var(--shadow)}.hero{padding:28px;background:linear-gradient(135deg,#fff,#eff6ff)}.hero h2{font-size:26px;margin-bottom:8px}.hero p{color:var(--muted);margin-bottom:20px}.quick-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.quick-btn{border:0;border-radius:14px;padding:16px;color:#fff;text-align:left;cursor:pointer;background:var(--primary);box-shadow:0 8px 16px rgba(37,99,235,.18)}.quick-btn strong{display:block;font-size:17px;margin-bottom:4px}.quick-btn span{font-size:13px;opacity:.9}.quick-btn:nth-child(2){background:#7c3aed}.quick-btn:nth-child(3){background:#059669}.quick-btn:nth-child(4){background:#ea580c}.panel{padding:20px}.panel h3{font-size:18px;margin-bottom:14px}.progress-list{display:grid;gap:12px}.progress-row{display:grid;grid-template-columns:76px 1fr auto;gap:10px;align-items:center;color:var(--muted);font-size:14px}.bar{height:9px;background:#e5e7eb;border-radius:999px;overflow:hidden}.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--primary),#22c55e);border-radius:999px}.control-panel{position:sticky;top:82px;z-index:90;display:flex;justify-content:space-between;align-items:end;flex-wrap:wrap;gap:14px;padding:14px;margin-bottom:18px;background:rgba(255,255,255,.96);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow)}.control-group{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.control-label{font-size:12px;color:var(--muted);display:block;margin-bottom:3px}select{border:1px solid var(--border);border-radius:10px;padding:9px 12px;background:#fff;min-width:170px;outline:none}.btn{border:0;border-radius:10px;padding:10px 14px;cursor:pointer;font-weight:700;transition:.18s;display:inline-flex;gap:6px;align-items:center;justify-content:center}.btn-primary{background:var(--primary);color:#fff}.btn-primary:hover{background:var(--primary-dark)}.btn-outline{background:#fff;color:var(--primary);border:1px solid var(--primary)}.btn-outline:hover{background:#eff6ff}.btn-danger{background:var(--danger);color:#fff}.stats{color:var(--muted);font-size:14px}.stats strong{color:var(--primary)}.question-list{display:grid;gap:18px}.question-card{padding:22px;scroll-margin-top:160px;border-left:6px solid #cbd5e1}.question-card.correct{border-left-color:var(--success);background:#fcfffd}.question-card.wrong{border-left-color:var(--danger);background:#fffafa}.question-card.highlight{outline:3px solid rgba(37,99,235,.25)}.question-title{display:flex;gap:12px;align-items:flex-start;font-size:17px;font-weight:700;margin-bottom:16px}.q-number{flex:0 0 auto;color:#fff;background:#64748b;border-radius:8px;padding:2px 9px;font-size:13px}.type-badge{display:inline-flex;padding:2px 8px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;margin-left:6px}.options{display:grid;gap:10px}.option{border:2px solid var(--border);background:#fff;border-radius:12px;padding:12px 14px;text-align:left;cursor:pointer;transition:.18s}.option:hover:not(:disabled){border-color:var(--primary);background:#eff6ff}.option.correct-option{border-color:var(--success);background:var(--success-bg);color:#166534;font-weight:800}.option.wrong-option{border-color:var(--danger);background:var(--danger-bg);color:#991b1b;font-weight:800}.option:disabled{cursor:not-allowed;opacity:.82}.tf-actions{display:flex;gap:12px;flex-wrap:wrap}.tf-btn{min-width:130px;border:2px solid var(--border);background:#fff;border-radius:12px;padding:12px 18px;cursor:pointer;font-weight:800}.tf-btn.true{color:var(--success);border-color:var(--success)}.tf-btn.false{color:var(--danger);border-color:var(--danger)}.tf-btn.selected-correct{background:var(--success);color:#fff}.tf-btn.selected-wrong{background:var(--danger);color:#fff}.fill-text{line-height:2.5;font-weight:600}.fill-input{width:150px;border:0;border-bottom:2px solid #94a3b8;background:#f8fafc;padding:4px 8px;text-align:center;color:var(--primary);font-weight:800;outline:none}.fill-input.correct-input{border-color:var(--success);background:var(--success-bg);color:#166534}.fill-input.wrong-input{border-color:var(--danger);background:var(--danger-bg);color:#991b1b}.card-actions{margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}.result-box{display:none;margin-top:18px;border:1px solid #fde68a;border-left:5px solid var(--warn);background:var(--warn-bg);border-radius:12px;overflow:hidden}.result-box.show{display:block}.result-head{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 14px;border-bottom:1px solid #fde68a}.result-status{font-weight:900}.result-status.ok{color:var(--success)}.result-status.no{color:var(--danger)}.explain-tabs{display:flex;gap:8px}.explain-tab{border:1px solid #fbbf24;background:#fff7ed;color:#92400e;border-radius:999px;padding:5px 10px;cursor:pointer;font-size:13px}.explain-tab.active{background:#f59e0b;color:#fff;font-weight:800}.result-content{padding:14px;color:#533f03}.answer-line{margin-bottom:8px;color:#111827;font-weight:800}.hidden{display:none!important}.empty-state{text-align:center;padding:48px 18px;color:var(--muted)}.wrong-list,.memory-list{display:grid;gap:12px}.wrong-item,.memory-card{padding:16px}.wrong-item{display:flex;justify-content:space-between;gap:14px;align-items:center;cursor:pointer;border-left:5px solid var(--danger)}.wrong-item:hover{background:#fff7f7}.memory-card strong{display:block;margin-bottom:6px}.memory-card p{color:var(--muted)}.code-answer{display:none;margin-top:12px;padding:12px;background:#f8fafc;border:1px solid var(--border);border-radius:12px}.code-answer.show{display:block}@media (max-width:760px){.home-grid{grid-template-columns:1fr}.quick-actions{grid-template-columns:1fr}.nav-inner{align-items:flex-start}.control-panel{top:108px}.progress-row{grid-template-columns:64px 1fr}.stats{width:100%}.tf-actions,.tf-btn{width:100%}.tf-btn{min-width:0}.question-card{padding:17px}.brand h1{font-size:19px}}
</style>
</head>
<body>
<nav class="navbar"><div class="nav-inner"><div class="brand"><h1>数控技术综合刷题系统</h1><p>最后一天别规划，直接冲刺。</p></div><div class="tabs"><button class="tab active" data-view="home" onclick="switchView('home')">首页</button><button class="tab" data-view="choice" onclick="switchView('choice')">选择题</button><button class="tab" data-view="judge" onclick="switchView('judge')">判断题</button><button class="tab" data-view="fill" onclick="switchView('fill')">填空题</button><button class="tab" data-view="code" onclick="switchView('code')">代码专项</button><button class="tab" data-view="wrong" onclick="switchView('wrong')">错题本 <span id="nav-wrong-count">0</span></button><button class="tab" data-view="memory" onclick="switchView('memory')">考前速记</button></div></div></nav>
<main class="container"><section id="home-view"><div class="home-grid"><div class="hero"><h2>考前冲刺</h2><p>别搞复杂计划，入口越少越好：错题、代码、速记、混合随机。</p><div class="quick-actions"><button class="quick-btn" onclick="startWrongSprint()"><strong>开始错题速刷</strong><span>只处理已经错过的题</span></button><button class="quick-btn" onclick="switchView('code')"><strong>进入代码专项</strong><span>G/M 指令、程序段拆解</span></button><button class="quick-btn" onclick="switchView('memory')"><strong>查看考前速记</strong><span>短句记忆，少废话</span></button><button class="quick-btn" onclick="startMixedMode()"><strong>随机混合刷题</strong><span>从三类基础题里随机抽</span></button></div></div><div class="panel"><h3>当前进度</h3><div class="progress-list" id="home-progress"></div></div></div></section><section id="practice-view" class="hidden"><div class="control-panel"><div class="control-group"><div><label class="control-label" for="question-selector">快速跳题</label><select id="question-selector" onchange="scrollToQuestion(this.value)"></select></div><div><label class="control-label" for="practice-filter">筛选</label><select id="practice-filter" onchange="renderPractice()"><option value="all">全部题目</option><option value="unanswered">未做</option><option value="wrong">只看错题</option></select></div></div><div class="control-group"><div class="stats">已答：<strong id="answered-progress">0</strong> / <span id="total-progress">0</span></div><button class="btn btn-outline" onclick="resetCurrentAnswers()">重做当前题型</button></div></div><div class="question-list" id="question-list"></div></section><section id="wrong-view" class="hidden"><div class="control-panel"><div><h3>错题本</h3><div class="stats">点击错题可清空该题作答并回到原题重做。</div></div><button class="btn btn-danger" onclick="clearWrongQuestions()">清空错题本</button></div><div class="wrong-list" id="wrong-list"></div></section><section id="memory-view" class="hidden"><div class="control-panel"><div><h3>考前速记</h3><div class="stats">只看短句，别把最后一天浪费在长篇解析上。</div></div><select id="memory-filter" onchange="renderMemoryList()"><option value="all">全部</option><option value="choice">选择题</option><option value="judge">判断题</option><option value="fill">填空题</option><option value="code">代码专项</option></select></div><div class="memory-list" id="memory-list"></div></section></main>
<script>
${appScript.replace('__BANK__', JSON.stringify(bank).replace(/</g, '\\u003c'))}
</script>
</body>
</html>`;

const out = path.join(baseDir, '数控技术综合刷题系统.html');
fs.writeFileSync(out, html, 'utf8');
console.log('已生成: ' + out);
console.log('选择题 ' + bank.choice.length + '，判断题 ' + bank.judge.length + '，填空题 ' + bank.fill.length + '，代码专项 ' + bank.code.length);
console.log('解析覆盖 ' + coveredIds.length + '/' + allQuestionIds.length);
if (missingIds.length) console.log('缺失解析: ' + missingIds.join(', '));
if (uncertainIds.length) console.log('需核对题目: ' + uncertainIds.join(', '));
