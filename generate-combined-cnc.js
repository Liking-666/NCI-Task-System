const fs = require('fs');
const path = require('path');
const vm = require('vm');

const baseDir = 'C:\\Users\\Liking\\Desktop\\新建文件夹';
const files = ['数控选择题刷.html', '填空题刷.html'];
const outlinePath = path.join(baseDir, 'cnc-outline.txt');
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
  throw new Error('未知题型');
}

function extractJudgeQuestionsFromOutline() {
  const text = fs.readFileSync(outlinePath, 'utf8');
  const start = text.indexOf('二、 判断题');
  const end = text.indexOf('三、单项选择题', start);
  if (start === -1 || end === -1) throw new Error('未找到提纲判断题区域');
  const section = text.slice(start, end).replace(/\f/g, '\n');
  const pattern = /(\d+)\.\s*\(\s*([√×])\s*\)\s*([\s\S]*?)(?=\n\s*\d+\.\s*\(\s*[√×]\s*\)|$)/g;
  const items = [];
  let match;
  while ((match = pattern.exec(section))) {
    const id = Number(match[1]);
    const answer = match[2] === '√';
    const raw = match[3].replace(/\s+/g, ' ').trim();
    const [titlePart, correctionPart = ''] = raw.split('/');
    const title = titlePart.trim().replace(/[。；;]*$/, '。');
    const correction = correctionPart.trim();
    items.push({ id, text: title, answer, correction });
  }
  if (items.length !== 110) throw new Error('判断题数量异常: ' + items.length);
  return items;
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
  if (q.lines) return q;
  const item = explanations[q.id];
  if (!item) return q;
  return { ...q, memory: item.memory || q.memory, explanation: item.explanation || q.explanation, uncertain: Boolean(item.uncertain) };
}

function compactText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function judgeKeywords(text) {
  const keys = ['G71','G72','G73','G70','G90','G91','G92','G96','G97','G04','G40','G41','G42','G43','G49','G54','G56','G74','G84','M00','M01','M06','M30','M98','M99','刀具半径补偿','刀具长度补偿','刀尖圆弧半径','恒线速度','机床参考点','机床坐标系','工件坐标系','主程序','子程序','顺铣','逆铣','固定循环','加工中心','自动换刀','背吃刀量','进给量','切削速度','表面粗糙度','积屑瘤','切削液','刀位点','对刀','回参考点','主运动','进给运动'];
  return keys.filter(key => String(text).includes(key)).slice(0, 5).join('、') || '题干限定词';
}

function judgeReason(text, correction, answer) {
  const t = text;
  if (correction) return '正确说法应按提纲改为“' + correction + '”。原句错在关键结论不对：不是整句话都要推翻，而是把这处概念、对象、方向、单位或适用条件改准。';
  if (/G4[01349]|G5[046]|刀尖|刀具半径|刀具长度|D值|H\d*/.test(t)) return '本题围绕刀具补偿。判断时先分清补偿对象：半径补偿改变刀具中心相对轮廓的位置，长度补偿改变刀尖在 Z 向的位置；补偿指令、补偿号和补偿值不能混为一谈。';
  if (/G7[0123]|G90|G92|G94|固定循环|粗车|精车|螺纹|G32|G74|G84|G83|G96|G97/.test(t)) return '本题围绕固定循环或 G 代码。判断时先看指令的用途和单位，再看它作用在哪一段轨迹上；车削循环里的 P/Q 是轮廓段号，不是普通坐标。';
  if (/坐标|参考点|机床原点|工件坐标|回零|回参考点|运动方向|Z 轴|X 和 Z|U 和 W/.test(t)) return '本题围绕坐标系。机床坐标系、工件坐标系、参考点不是一回事；编程默认按刀具相对工件运动理解，不能把机床部件实际运动直接等同于编程方向。';
  if (/主轴|主运动|进给|切削速度|背吃刀量|进给量|切削液|切屑|积屑瘤|前角|粗加工|精加工|表面粗糙度/.test(t)) return '本题围绕切削原理。粗加工主要看效率和切除余量，精加工主要看表面质量和精度；切削速度、进给量、背吃刀量分别影响温度/寿命、粗糙度、切削力。';
  if (/铣|顺铣|逆铣|内轮廓|圆弧|切入|切出|暂停|刀痕|过切|少切/.test(t)) return '本题围绕铣削和轮廓加工。判断重点是刀具如何进入/退出轮廓、圆弧方向和是否会留下刀痕；封闭轮廓尤其要避免法向硬切。';
  if (/加工中心|换刀|M06|刀库|夹具|自动换刀|孔|钻|扩|铰|镗/.test(t)) return '本题围绕加工中心。加工中心的核心是自动换刀和多工序集中；孔加工路线还要看孔径、有无毛坯孔和精度要求，不能一套路线套所有孔。';
  if (/子程序|主程序|M98|M99|程序段|程序号|模态|非模态|G04|M00|M01|M30/.test(t)) return '本题围绕程序结构。程序按程序段执行，不按程序号大小执行；M98 是调用子程序，M99 是返回，M00/M01 都会停但触发条件不同。';
  if (/刀具|刀片|菱形|圆形|立铣刀|镗刀|刀位点|对刀点/.test(t)) return '本题围绕刀具与刀位点。数控程序描述的是刀位点轨迹，不是刀具实体外形；不同刀具的刀位点和受力特点不同。';
  return answer ? '本题是提纲确认的正确表述。复习时保留题干中的限定条件，不要把对象、方向或适用范围扩大。' : '本题是提纲确认的错误表述。复习时不要背原句，要找到被偷换的概念、方向、单位或适用范围。';
}

function judgeMemoryFor(q, answerText) {
  if (q.correction) return '判' + answerText + '；改成：' + q.correction + '。';
  return '判' + answerText + '；关键词：' + judgeKeywords(q.text) + '。';
}

function judgeExplanationFor(q, answerText) {
  const keywords = judgeKeywords(q.text);
  const reason = judgeReason(q.text, q.correction, q.answer);
  if (q.answer) {
    return [
      '判断：正确。',
      '题干原句：' + q.text,
      '为什么对：' + reason,
      '本题抓手：' + keywords + '。',
      '怎么背：这句话本身就是提纲认可的标准说法，背的时候不要改它的对象、方向、单位和适用条件。'
    ].join('\n');
  }
  return [
    '判断：错误。',
    '题干原句：' + q.text,
    '提纲纠错：' + (q.correction || '提纲未写出具体改法，需要按教材标准表述核对。'),
    '为什么错：' + reason,
    '本题抓手：' + keywords + '。',
    '怎么背：不要背题干原句；把它和“提纲纠错”对照记，考试遇到同类偷换就按纠错后的说法判断。'
  ].join('\n');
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
    const memory = judgeMemoryFor(q, answerText);
    const explanation = judgeExplanationFor(q, answerText);
    return { id: 'judge-' + number, number, type, title: q.text, answer: q.answer, answerText, memory, explanation, correction: q.correction };
  }
  const answerText = q.answers.join('；');
  return applyExplanation({ id: 'fill-' + number, number, type, title: q.text, answers: q.answers, answerText, memory: memoryFor(type, answerText), explanation: explanationFor(type, answerText) });
}

const loaded = files.map(file => {
  const raw = extractQuestions(file);
  const type = inferType(raw);
  return { type, questions: raw.map((q, i) => normalize(type, q, i)) };
});

const judgeQuestions = extractJudgeQuestionsFromOutline().map((q, i) => normalize('judge', q, i));

function programQuestion(id, number, title, memory, lines) {
  return {
    id,
    number,
    type: 'code',
    title,
    answerText: '见下方完整程序和逐行解析。',
    memory,
    explanation: lines.map(line => line.code + '：' + line.meaning + '；' + line.codes.join('；')).join('\n'),
    lines
  };
}

const codeQuestions = [
  programQuestion('code-1', 1, '程序题 1：G71 粗车循环 + G70 精车循环', 'G71 两行记法：第一行定吃刀和退刀，第二行定轮廓段 P-Q、精余量 U/W 和粗车进给；G70 按同一 P-Q 轮廓精加工。', [
    { code:'O0001', meaning:'程序号，表示第 1 个车削程序开始。', codes:['O：程序编号，用来区分程序'] },
    { code:'N10 T0101', meaning:'选择 1 号刀具并调用 1 号刀补，为外圆车削做准备。', codes:['T0101：前两位 01 是刀号，后两位 01 是刀具补偿号'] },
    { code:'N20 M03 S500', meaning:'主轴正转，粗加工阶段主轴转速设为 500 r/min。', codes:['M03：主轴正转','S500：主轴转速 500 r/min'] },
    { code:'N30 G99', meaning:'进给单位改为每转进给，后面的 F0.2、F0.1 按 mm/r 理解。', codes:['G99：每转进给，车削常用'] },
    { code:'N40 G00 X52 Z2 G42', meaning:'快速到粗车循环起点附近，并建立刀尖圆弧半径右补偿。', codes:['G00：快速定位','X52 Z2：到毛坯外侧、端面前方安全点','G42：刀尖圆弧半径右补偿'] },
    { code:'N50 G71 U2 R0.5', meaning:'定义 G71 粗车循环第一行：每次径向切深 2 mm，退刀量 0.5 mm。', codes:['G71：外径/内径粗车复合循环','U2：X 向每次背吃刀量','R0.5：每刀结束后的退刀量'] },
    { code:'N60 G71 P70 Q160 U2 W0.2 F0.2', meaning:'执行粗车：按 N70 到 N160 的轮廓粗加工，X 向留 2 mm、Z 向留 0.2 mm，粗车进给 0.2 mm/r。', codes:['P70：精加工轮廓起始段','Q160：精加工轮廓结束段','U2：X 向精加工余量','W0.2：Z 向精加工余量','F0.2：粗车进给量'] },
    { code:'N70 G00 X0', meaning:'轮廓起点段，快速到端面中心线位置。', codes:['N70：P 指向的轮廓起点','X0：车床直径编程下的中心线'] },
    { code:'N80 G01 Z0 F0.1', meaning:'直线进给到右端面，精加工轮廓进给量设为 0.1 mm/r。', codes:['G01：直线插补','Z0：工件右端面','F0.1：精加工进给量'] },
    { code:'N90 G01 X15 C2', meaning:'车削到 X15，并加工 2 mm 倒角。', codes:['X15：目标直径 15 mm','C2：倒角尺寸 2 mm'] },
    { code:'N100 Z-22.5', meaning:'沿 Z 负方向车削直径 15 的台阶长度到 Z-22.5。', codes:['省略 G01：继承上一段直线插补','Z-22.5：轴向终点'] },
    { code:'N110 G02 X20 Z-25 R2.5', meaning:'加工顺时针圆弧过渡，从 X15/Z-22.5 过渡到 X20/Z-25。', codes:['G02：顺时针圆弧插补','R2.5：圆弧半径 2.5 mm','X20 Z-25：圆弧终点'] },
    { code:'N120 G01 Z-35', meaning:'沿 Z 方向直线加工直径 20 的外圆段。', codes:['G01：直线插补','Z-35：轴向终点'] },
    { code:'N130 G03 X34 W-7 R7', meaning:'加工逆时针圆弧，终点直径到 X34，Z 方向相对再走 -7。', codes:['G03：逆时针圆弧插补','W-7：Z 向增量 -7 mm','R7：圆弧半径 7 mm'] },
    { code:'N140 G01 Z-50', meaning:'直线车削到 Z-50。', codes:['G01：直线插补','Z-50：轴向绝对坐标'] },
    { code:'N150 G01 X44 Z-60', meaning:'加工斜线轮廓，直径增至 X44，同时 Z 到 -60。', codes:['X44 Z-60：斜线终点坐标'] },
    { code:'N160 G01 X44 Z-80', meaning:'加工直径 44 的外圆段到 Z-80，作为 G71/G70 轮廓终点。', codes:['N160：Q 指向的轮廓终点','X44 Z-80：终点坐标'] },
    { code:'N170 M05', meaning:'粗加工后主轴停止，准备暂停或调整。', codes:['M05：主轴停止'] },
    { code:'N180 M00', meaning:'程序无条件暂停，便于检查、测量或准备精加工。', codes:['M00：无条件暂停'] },
    { code:'N190 M03 S1000', meaning:'主轴重新正转，精加工转速提高到 1000 r/min。', codes:['M03：主轴正转','S1000：精加工转速'] },
    { code:'N200 G00 X52 Z2', meaning:'快速回到精加工循环起点。', codes:['G00：快速定位','X52 Z2：安全起点'] },
    { code:'N210 G70 P70 Q160', meaning:'按 N70 到 N160 的轮廓进行精加工，去掉前面保留的精加工余量。', codes:['G70：精加工循环','P70 Q160：复用轮廓程序段范围'] },
    { code:'N220 G00 X100', meaning:'精加工后 X 向快速退刀到安全直径。', codes:['G00：快速退刀','X100：远离工件'] },
    { code:'N230 Z100 G40 M30', meaning:'Z 向退到安全位置，取消刀补，程序结束并返回开头。', codes:['Z100：轴向安全位置','G40：取消刀尖半径补偿','M30：程序结束并复位'] }
  ]),
  programQuestion('code-2', 6, '程序题 6：G72 端面粗车循环 + G70 精车循环', 'G72 是端面/径向余量较大时常用的复合粗车循环；第一行 W 是 Z 向切深，第二行 P-Q 给精加工轮廓，G70 再按同一轮廓精车。', [
    { code:'O0005', meaning:'程序号，题 6 的参考答案程序开始。', codes:['O：程序编号'] },
    { code:'N10 T0101 M03 S500', meaning:'选择 1 号刀 1 号刀补，主轴正转，转速 500 r/min。', codes:['T0101：1 号刀和 1 号刀补','M03：主轴正转','S500：转速 500 r/min'] },
    { code:'N20 G00 G54 X150.0 Z80.0', meaning:'在 G54 工件坐标系中快速到远离工件的安全位置。', codes:['G00：快速定位','G54：工件坐标系','X150.0 Z80.0：安全点'] },
    { code:'N30 G41 X80. Z3.', meaning:'快速接近循环起点并建立刀尖圆弧半径左补偿。', codes:['G41：刀尖半径左补偿','X80 Z3：循环起点附近'] },
    { code:'N40 G72 W1.2 R0.5', meaning:'定义 G72 第一行：Z 向每次切深 1.2 mm，退刀量 0.5 mm。', codes:['G72：端面粗车复合循环','W1.2：Z 向每次吃刀量','R0.5：退刀量'] },
    { code:'N50 G72 P60 Q170 U0.5 W0.2 F100', meaning:'执行粗车：按 N60 到 N170 的轮廓粗加工，X 向留 0.5、Z 向留 0.2，粗加工进给 100 mm/min。', codes:['P60 Q170：轮廓起止段','U0.5：X 向精余量','W0.2：Z 向精余量','F100：粗加工进给速度'] },
    { code:'N60 G00 Z-60.0', meaning:'轮廓开始段，快速到 Z-60 的起始位置。', codes:['N60：P 指向的起点','G00：快速定位','Z-60.0：轴向位置'] },
    { code:'N70 G01 X74.0 F50', meaning:'直线进给到 X74，精加工轮廓进给速度为 50。', codes:['G01：直线插补','X74.0：目标直径','F50：精加工进给'] },
    { code:'N80 Z-50.0', meaning:'保持当前 X，沿 Z 正方向加工到 Z-50。', codes:['省略 G01：继承直线插补','Z-50.0：轴向终点'] },
    { code:'N90 X54. Z-40.', meaning:'加工斜线轮廓，直径减到 X54，Z 到 -40。', codes:['X54 Z-40：斜线终点'] },
    { code:'N100 W10.0', meaning:'用增量 W 指令让 Z 方向增加 10 mm。', codes:['W10.0：Z 向增量 +10 mm'] },
    { code:'N110 G02 U-8.0 W4.0 R4.0', meaning:'顺时针圆弧过渡，X 向直径增量 -8，Z 向增量 +4，圆弧半径 4。', codes:['G02：顺时针圆弧','U-8.0：X 向增量','W4.0：Z 向增量','R4.0：圆弧半径'] },
    { code:'N120 G01 X30.0', meaning:'直线加工到直径 X30。', codes:['G01：直线插补','X30.0：目标直径'] },
    { code:'N130 Z-15.0', meaning:'沿 Z 向加工到 Z-15。', codes:['Z-15.0：轴向终点'] },
    { code:'N140 X10.0', meaning:'直线加工到直径 X10。', codes:['X10.0：目标直径'] },
    { code:'N160 Z-2.0', meaning:'沿 Z 向加工到 Z-2，接近端面位置。', codes:['Z-2.0：轴向终点'] },
    { code:'N170 X0 Z3.0', meaning:'轮廓结束段，到中心线并回到端面前方，作为 Q 指定的终点。', codes:['N170：Q 指向的轮廓终点','X0：中心线','Z3.0：端面外安全位置'] },
    { code:'N180 G70 P60 Q170', meaning:'按 N60 到 N170 的轮廓执行精加工。', codes:['G70：精加工循环','P60 Q170：复用轮廓段'] },
    { code:'N190 G00 G40 X150. Z80. T0100', meaning:'快速退回安全点，取消刀尖半径补偿，并取消 1 号刀补。', codes:['G00：快速定位','G40：取消刀补','X150 Z80：安全点','T0100：取消刀补/换刀准备'] },
    { code:'N200 M30', meaning:'程序结束并返回程序开头。', codes:['M30：程序结束复位'] }
  ]),
  programQuestion('code-3', 11, '程序题 11：不用半径补偿铣削三个字母', '不用刀补时，坐标就是刀心轨迹；每个字母按“快速到起点—下刀到 Z-2—按轮廓切削—抬刀 Z2—转下一个字母”背。', [
    { code:'O0010', meaning:'程序号，题 11 的铣削程序开始。', codes:['O：程序编号'] },
    { code:'N0010 G54 X0 Y0 Z100', meaning:'建立/使用 G54 工件坐标系，刀具在左下角坐标原点上方安全高度。', codes:['G54：工件坐标系','X0 Y0：平面原点','Z100：安全高度'] },
    { code:'N0015 T01', meaning:'选择 1 号刀，即直径 6 mm 铣刀。', codes:['T01：1 号刀具'] },
    { code:'N0020 M03 S1000', meaning:'主轴正转，转速 1000 r/min。', codes:['M03：主轴正转','S1000：主轴转速'] },
    { code:'N0025 G43 H01 G00 Z2', meaning:'建立刀具长度补偿并快速到 Z2 安全接近高度。', codes:['G43：刀长正补偿','H01：1 号长度补偿','G00：快速定位','Z2：工件上方 2 mm'] },
    { code:'N0030 X15 Y35', meaning:'快速移到第一个字母的起笔点。', codes:['X15 Y35：第一个字母起点坐标'] },
    { code:'N0040 G01 Z-2 F60', meaning:'以 60 mm/min 下刀到加工深度 2 mm。', codes:['G01：直线进给','Z-2：铣削深度','F60：下刀进给速度'] },
    { code:'N0050 X45 F100', meaning:'横向切削到 X45，开始形成第一个字母的轮廓。', codes:['X45：终点坐标','F100：切削进给速度'] },
    { code:'N0060 G03 X45 Y55 I0 J10', meaning:'逆时针圆弧到 X45 Y55，圆心相对起点 I0 J10。', codes:['G03：逆时针圆弧','I0 J10：圆心相对坐标','X45 Y55：圆弧终点'] },
    { code:'N0070 G01 X15', meaning:'直线切削回 X15。', codes:['G01：直线插补','X15：终点 X 坐标'] },
    { code:'N0080 Y15', meaning:'沿 Y 向切削到 Y15。', codes:['Y15：终点 Y 坐标'] },
    { code:'N0090 X45', meaning:'沿 X 向切削到 X45。', codes:['X45：终点 X 坐标'] },
    { code:'N0100 G03 X45 Y35 I0 J10', meaning:'用逆时针圆弧回到 X45 Y35，完成该字母的圆弧部分。', codes:['G03：逆时针圆弧','I0 J10：圆心偏置','X45 Y35：终点'] },
    { code:'N0110 G00 Z2', meaning:'抬刀到 Z2，避免横移划伤工件。', codes:['G00：快速移动','Z2：安全高度'] },
    { code:'N0120 X110 Y35', meaning:'快速移到第二个字母的起笔点。', codes:['X110 Y35：第二个字母起点'] },
    { code:'N0130 G01 Z-2 F60', meaning:'再次下刀到 Z-2。', codes:['G01：直线进给','Z-2：加工深度','F60：下刀速度'] },
    { code:'N0140 G03 X110 Y35 I-20 J0 F100', meaning:'以当前位置为起终点加工整圆/圆弧轮廓，圆心在左侧 20 mm 处。', codes:['G03：逆时针圆弧','I-20 J0：圆心相对起点在 X 负方向','F100：切削进给'] },
    { code:'N0150 G00 Z2', meaning:'抬刀到安全高度。', codes:['G00：快速抬刀','Z2：安全高度'] },
    { code:'N0160 X125 Y25', meaning:'快速移到第三个字母起笔点。', codes:['X125 Y25：第三个字母起点'] },
    { code:'N0170 G01 Z-2 F60', meaning:'下刀到加工深度。', codes:['G01：直线进给','Z-2：加工深度','F60：下刀进给'] },
    { code:'N0180 G03 X135 Y15 I10 J0 F100', meaning:'逆时针圆弧切削到 X135 Y15，圆心在 X 正方向 10 mm。', codes:['G03：逆时针圆弧','I10 J0：圆心相对坐标','F100：切削进给'] },
    { code:'N0190 G01 X155', meaning:'直线切削到 X155。', codes:['G01：直线插补','X155：终点'] },
    { code:'N0200 G03 X155 Y35 I0 J10', meaning:'逆时针圆弧到 X155 Y35。', codes:['G03：逆时针圆弧','I0 J10：圆心偏置'] },
    { code:'N0210 G01 X135', meaning:'直线切削到 X135。', codes:['G01：直线插补','X135：终点'] },
    { code:'N0220 G02 X135 Y55 I0 J10', meaning:'顺时针圆弧到 X135 Y55。', codes:['G02：顺时针圆弧','I0 J10：圆心偏置'] },
    { code:'N0230 G01 X155', meaning:'直线切削到 X155。', codes:['G01：直线插补','X155：终点'] },
    { code:'N0240 G02 X165 Y45 I0 J-10', meaning:'顺时针圆弧切削到 X165 Y45，圆心在 Y 负方向 10 mm。', codes:['G02：顺时针圆弧','I0 J-10：圆心相对坐标'] },
    { code:'N0250 G49 G00 Z100', meaning:'取消刀长补偿并快速抬刀到 Z100。', codes:['G49：取消刀长补偿','G00：快速定位','Z100：安全高度'] },
    { code:'N0260 X0 Y0', meaning:'快速回到平面原点。', codes:['X0 Y0：工件坐标原点'] },
    { code:'N0270 M30', meaning:'程序结束并返回开头。', codes:['M30：程序结束复位'] }
  ]),
  programQuestion('code-4', 12, '程序题 12：G41 刀具半径补偿铣削凹模', '凹模题抓三点：G90/G54 绝对坐标，G41 D01 建立左刀补，G40 取消刀补；Z-5 是加工深度，R10 是四角圆弧半径。', [
    { code:'O0012', meaning:'程序号，题 12 的凹模加工程序开始。', codes:['O：程序编号'] },
    { code:'N10 G90 G54 G00 X0 Y0 Z100', meaning:'用 G54 工件坐标系和绝对编程，快速到中心上方安全高度。', codes:['G90：绝对坐标编程','G54：工件坐标系','G00：快速定位','X0 Y0：对称中心','Z100：安全高度'] },
    { code:'N20 M03 S800', meaning:'主轴正转，转速 800 r/min。', codes:['M03：主轴正转','S800：主轴转速'] },
    { code:'N30 Z2', meaning:'快速下降到工件上表面上方 2 mm 的安全接近平面。', codes:['省略 G00：继承快速定位','Z2：接近高度'] },
    { code:'N40 X-30 Y0', meaning:'快速移动到刀补建立前的轮廓接近位置。', codes:['X-30 Y0：左侧中间位置'] },
    { code:'N50 G01 Z-5 F120', meaning:'以 120 mm/min 进给下刀到凹模加工深度 5 mm。', codes:['G01：直线进给','Z-5：加工深度','F120：进给速度'] },
    { code:'N60 G41 X-30 Y-30 D01', meaning:'建立左刀具半径补偿，补偿值取 D01，并切入到左下角附近。', codes:['G41：刀具半径左补偿','D01：调用 1 号半径补偿值','X-30 Y-30：补偿建立后的目标点'] },
    { code:'N70 X30', meaning:'沿下边直线切削到 X30，Y 保持 -30。', codes:['省略 G01：继承直线插补','X30：下边终点'] },
    { code:'N80 G03 X40 Y-20 R10', meaning:'逆时针加工右下角 R10 圆弧。', codes:['G03：逆时针圆弧','X40 Y-20：圆弧终点','R10：圆角半径'] },
    { code:'N90 G01 Y20', meaning:'沿右侧直线切削到 Y20。', codes:['G01：直线插补','Y20：右侧直线终点'] },
    { code:'N100 G03 X30 Y30 R10', meaning:'逆时针加工右上角 R10 圆弧。', codes:['G03：逆时针圆弧','X30 Y30：圆弧终点','R10：圆角半径'] },
    { code:'N110 G01 X-30', meaning:'沿上边直线切削到 X-30。', codes:['G01：直线插补','X-30：上边终点'] },
    { code:'N120 G03 X-40 Y20 R10', meaning:'逆时针加工左上角 R10 圆弧。', codes:['G03：逆时针圆弧','X-40 Y20：圆弧终点','R10：圆角半径'] },
    { code:'N130 G01 Y-20', meaning:'沿左侧直线切削到 Y-20。', codes:['G01：直线插补','Y-20：左侧直线终点'] },
    { code:'N140 G03 X-30 Y-30 R10', meaning:'逆时针加工左下角 R10 圆弧，回到下边起点附近。', codes:['G03：逆时针圆弧','X-30 Y-30：圆弧终点','R10：圆角半径'] },
    { code:'N150 G00 Z100', meaning:'快速抬刀到安全高度。', codes:['G00：快速定位','Z100：安全高度'] },
    { code:'N160 G40 X0 Y0', meaning:'取消刀具半径补偿，并回到工件中心。', codes:['G40：取消半径补偿','X0 Y0：返回中心'] },
    { code:'N170 M30', meaning:'程序结束并返回开头。', codes:['M30：程序结束复位'] }
  ])
];

const bank = {
  choice: loaded.find(x => x.type === 'choice').questions,
  judge: judgeQuestions,
  fill: loaded.find(x => x.type === 'fill').questions,
  code: codeQuestions
};

const allQuestionsForStats = [].concat(bank.choice, bank.judge, bank.fill, bank.code);
const allQuestionIds = allQuestionsForStats.map(q => q.id);
const coveredIds = allQuestionsForStats.filter(q => q.memory && q.explanation).map(q => q.id);
const missingIds = allQuestionsForStats.filter(q => !q.memory || !q.explanation).map(q => q.id);
const uncertainIds = allQuestionsForStats.filter(q => q.uncertain).map(q => q.id);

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
function renderProgramLines(q){return '<div class="program-lines">'+q.lines.map((line,i)=>'<div class="program-line"><div class="program-code"><span>'+(i+1)+'</span><code>'+h(line.code)+'</code></div><div class="program-meaning">'+h(line.meaning)+'</div><ul>'+line.codes.map(c=>'<li>'+h(c)+'</li>').join('')+'</ul></div>').join('')+'</div>'}
function renderCodeCard(q){const judge=q.type==='code-judge';const program=q.lines?'<div class="program-preview"><strong>完整程序</strong><pre>'+q.lines.map(line=>h(line.code)).join('\n')+'</pre></div>':'';const action=judge?'<div class="tf-actions"><button class="tf-btn true q-'+q.id+'-tf" onclick="submitCodeJudge(\''+q.id+'\',true)">正确</button><button class="tf-btn false q-'+q.id+'-tf" onclick="submitCodeJudge(\''+q.id+'\',false)">错误</button></div>':'<button class="btn btn-primary" onclick="showCodeAnswer(\''+q.id+'\')">显示逐行解析</button><div class="code-answer" id="code-answer-'+q.id+'"><strong>逐行解答与分析：</strong>'+(q.lines?renderProgramLines(q):h(q.answerText))+'</div>';return '<article class="question-card" id="q-card-'+q.id+'"><div class="question-title"><span class="q-number">'+q.number+'</span><div>'+h(q.title)+' <span class="type-badge">代码专项</span></div></div>'+program+action+renderResultBox(q)+'</article>'}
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
:root{--primary:#2563eb;--primary-dark:#1e40af;--success:#16a34a;--success-bg:#ecfdf5;--danger:#dc2626;--danger-bg:#fef2f2;--warn:#f59e0b;--warn-bg:#fffbeb;--bg:#f1f5f9;--card:#fff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--shadow:0 10px 25px rgba(15,23,42,.08)}*{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI','Microsoft YaHei','PingFang SC',sans-serif}body{background:var(--bg);color:var(--text);line-height:1.65;padding-bottom:48px}button,input,select{font:inherit}.navbar{position:sticky;top:0;z-index:100;background:linear-gradient(135deg,#0f172a,#2563eb);color:#fff;box-shadow:var(--shadow)}.nav-inner{max-width:1120px;margin:0 auto;padding:16px;display:flex;justify-content:space-between;gap:16px;align-items:center;flex-wrap:wrap}.brand h1{font-size:22px;line-height:1.2}.brand p{font-size:13px;opacity:.82;margin-top:4px}.tabs{display:flex;gap:8px;flex-wrap:wrap}.tab{border:1px solid rgba(255,255,255,.28);color:#fff;background:rgba(255,255,255,.12);border-radius:999px;padding:8px 14px;cursor:pointer;transition:.2s}.tab:hover,.tab.active{background:#fff;color:#1e3a8a;font-weight:700}.container{max-width:1120px;margin:20px auto;padding:0 16px}.home-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:18px}.hero,.panel,.question-card,.wrong-item,.memory-card{background:var(--card);border:1px solid var(--border);border-radius:18px;box-shadow:var(--shadow)}.hero{padding:28px;background:linear-gradient(135deg,#fff,#eff6ff)}.hero h2{font-size:26px;margin-bottom:8px}.hero p{color:var(--muted);margin-bottom:20px}.quick-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.quick-btn{border:0;border-radius:14px;padding:16px;color:#fff;text-align:left;cursor:pointer;background:var(--primary);box-shadow:0 8px 16px rgba(37,99,235,.18)}.quick-btn strong{display:block;font-size:17px;margin-bottom:4px}.quick-btn span{font-size:13px;opacity:.9}.quick-btn:nth-child(2){background:#7c3aed}.quick-btn:nth-child(3){background:#059669}.quick-btn:nth-child(4){background:#ea580c}.panel{padding:20px}.panel h3{font-size:18px;margin-bottom:14px}.progress-list{display:grid;gap:12px}.progress-row{display:grid;grid-template-columns:76px 1fr auto;gap:10px;align-items:center;color:var(--muted);font-size:14px}.bar{height:9px;background:#e5e7eb;border-radius:999px;overflow:hidden}.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--primary),#22c55e);border-radius:999px}.control-panel{position:sticky;top:82px;z-index:90;display:flex;justify-content:space-between;align-items:end;flex-wrap:wrap;gap:14px;padding:14px;margin-bottom:18px;background:rgba(255,255,255,.96);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow)}.control-group{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.control-label{font-size:12px;color:var(--muted);display:block;margin-bottom:3px}select{border:1px solid var(--border);border-radius:10px;padding:9px 12px;background:#fff;min-width:170px;outline:none}.btn{border:0;border-radius:10px;padding:10px 14px;cursor:pointer;font-weight:700;transition:.18s;display:inline-flex;gap:6px;align-items:center;justify-content:center}.btn-primary{background:var(--primary);color:#fff}.btn-primary:hover{background:var(--primary-dark)}.btn-outline{background:#fff;color:var(--primary);border:1px solid var(--primary)}.btn-outline:hover{background:#eff6ff}.btn-danger{background:var(--danger);color:#fff}.stats{color:var(--muted);font-size:14px}.stats strong{color:var(--primary)}.question-list{display:grid;gap:18px}.question-card{padding:22px;scroll-margin-top:160px;border-left:6px solid #cbd5e1}.question-card.correct{border-left-color:var(--success);background:#fcfffd}.question-card.wrong{border-left-color:var(--danger);background:#fffafa}.question-card.highlight{outline:3px solid rgba(37,99,235,.25)}.question-title{display:flex;gap:12px;align-items:flex-start;font-size:17px;font-weight:700;margin-bottom:16px}.q-number{flex:0 0 auto;color:#fff;background:#64748b;border-radius:8px;padding:2px 9px;font-size:13px}.type-badge{display:inline-flex;padding:2px 8px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;margin-left:6px}.options{display:grid;gap:10px}.option{border:2px solid var(--border);background:#fff;border-radius:12px;padding:12px 14px;text-align:left;cursor:pointer;transition:.18s}.option:hover:not(:disabled){border-color:var(--primary);background:#eff6ff}.option.correct-option{border-color:var(--success);background:var(--success-bg);color:#166534;font-weight:800}.option.wrong-option{border-color:var(--danger);background:var(--danger-bg);color:#991b1b;font-weight:800}.option:disabled{cursor:not-allowed;opacity:.82}.tf-actions{display:flex;gap:12px;flex-wrap:wrap}.tf-btn{min-width:130px;border:2px solid var(--border);background:#fff;border-radius:12px;padding:12px 18px;cursor:pointer;font-weight:800}.tf-btn.true{color:var(--success);border-color:var(--success)}.tf-btn.false{color:var(--danger);border-color:var(--danger)}.tf-btn.selected-correct{background:var(--success);color:#fff}.tf-btn.selected-wrong{background:var(--danger);color:#fff}.fill-text{line-height:2.5;font-weight:600}.fill-input{width:150px;border:0;border-bottom:2px solid #94a3b8;background:#f8fafc;padding:4px 8px;text-align:center;color:var(--primary);font-weight:800;outline:none}.fill-input.correct-input{border-color:var(--success);background:var(--success-bg);color:#166534}.fill-input.wrong-input{border-color:var(--danger);background:var(--danger-bg);color:#991b1b}.card-actions{margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}.result-box{display:none;margin-top:18px;border:1px solid #fde68a;border-left:5px solid var(--warn);background:var(--warn-bg);border-radius:12px;overflow:hidden}.result-box.show{display:block}.result-head{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 14px;border-bottom:1px solid #fde68a}.result-status{font-weight:900}.result-status.ok{color:var(--success)}.result-status.no{color:var(--danger)}.explain-tabs{display:flex;gap:8px}.explain-tab{border:1px solid #fbbf24;background:#fff7ed;color:#92400e;border-radius:999px;padding:5px 10px;cursor:pointer;font-size:13px}.explain-tab.active{background:#f59e0b;color:#fff;font-weight:800}.result-content{padding:14px;color:#533f03}.answer-line{margin-bottom:8px;color:#111827;font-weight:800}[id^="explain-content-"]{white-space:pre-line}.hidden{display:none!important}.empty-state{text-align:center;padding:48px 18px;color:var(--muted)}.wrong-list,.memory-list{display:grid;gap:12px}.wrong-item,.memory-card{padding:16px}.wrong-item{display:flex;justify-content:space-between;gap:14px;align-items:center;cursor:pointer;border-left:5px solid var(--danger)}.wrong-item:hover{background:#fff7f7}.memory-card strong{display:block;margin-bottom:6px}.memory-card p{color:var(--muted)}.code-answer{display:none;margin-top:12px;padding:12px;background:#f8fafc;border:1px solid var(--border);border-radius:12px}.code-answer.show{display:block}.program-preview{margin:12px 0 16px;padding:14px;background:#0f172a;color:#e2e8f0;border-radius:14px;overflow:auto}.program-preview strong{display:block;margin-bottom:8px;color:#fff}.program-preview pre{font:14px/1.65 Consolas,'Courier New',monospace;white-space:pre}.program-lines{display:grid;gap:12px;margin-top:10px}.program-line{display:grid;grid-template-columns:minmax(190px,.8fr) 1.2fr;gap:10px;padding:12px;background:#fff;border:1px solid var(--border);border-radius:12px}.program-code{display:flex;gap:8px;align-items:flex-start}.program-code span{flex:0 0 auto;background:#dbeafe;color:#1d4ed8;border-radius:8px;padding:1px 7px;font-weight:900}.program-code code{font:14px/1.5 Consolas,'Courier New',monospace;color:#111827}.program-meaning{font-weight:800;color:#0f172a}.program-line ul{grid-column:1/-1;margin-left:22px;color:var(--muted)}@media (max-width:760px){.home-grid{grid-template-columns:1fr}.quick-actions{grid-template-columns:1fr}.nav-inner{align-items:flex-start}.control-panel{top:108px}.progress-row{grid-template-columns:64px 1fr}.stats{width:100%}.tf-actions,.tf-btn{width:100%}.tf-btn{min-width:0}.question-card{padding:17px}.brand h1{font-size:19px}.program-line{grid-template-columns:1fr}.program-preview pre{font-size:13px}}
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
