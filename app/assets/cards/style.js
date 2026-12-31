// How the cards look. It is a script, so that the same text dresses their screens, a card in the Feed and the page of the tests, each closed off from the reader's own styles.
window.CARD_CSS = `
/* The colours are those of the reader, some darker or lighter: every text has a contrast of 7 or more on what is behind it, in both themes; code-cards/tests/ui_test.js measures it. */
:host,:root .page{--bg:#f6f4ef;--card:#fff;--ink:#1b2a41;--dim:#404c5b;--line:#d8d1c2;--accent:#154c73;--on:#fff;--ok:#17523a;--okbg:#dcefe4;--no:#8a1f16;--nobg:#fbe5e1;--mark:#ffeebc;--fn:#154c73;--str:#17523a;--num:#7a3800;--kw:#6a2390}
:host-context([data-theme=dark]),:root[data-theme=dark] .page{--bg:#1b2a41;--card:#24364f;--ink:#eef2f7;--dim:#c9d3df;--line:#40587c;--accent:#b3daf8;--on:#0f1c30;--ok:#ade9ca;--okbg:#184433;--no:#ffc8bf;--nobg:#54303a;--mark:#413d20;--fn:#b3daf8;--str:#b5ebc3;--num:#fbcc9f;--kw:#e8ccfb}
*{box-sizing:border-box}
/* The page scrolls between the top and the dock; the dock holds the main button, always in the same place. */
.page{height:100%;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:17px/1.45 sans-serif}
#app{flex:1;overflow-y:auto}#app>div{max-width:600px;margin:0 auto;padding:0 16px 20px}
#dock{padding:10px 16px;border-top:1px solid var(--line)}#dock[hidden]{display:none}#dock>div{max-width:568px;margin:0 auto;display:grid;gap:8px}
h1{font-size:26px;line-height:1.2;margin:16px 0 8px}h2{font-size:20px;line-height:1.3;margin:4px 0}h3{font-size:16px;margin:20px 0 6px}p{margin:8px 0}h2,p,.say,li{text-wrap:pretty;overflow-wrap:anywhere}.dim{color:var(--dim)}
button,input,textarea{font:inherit;color:inherit;min-height:48px;border-radius:12px;border:1px solid var(--line);background:var(--card);padding:10px 14px}
button{text-align:left}button:focus-visible{outline:3px solid var(--accent);outline-offset:-3px}
.main{background:var(--accent);border-color:var(--accent);color:var(--on);font-weight:700;text-align:center;font-size:18px;min-height:52px}
.link{border:0;background:none;color:var(--accent);padding:10px 0;min-width:48px}
.same{display:block;text-align:left}.same,#same,#same code{overflow-wrap:anywhere;white-space:normal}#same{margin:12px 0 0}
.item{display:block;width:100%;margin:8px 0}.item b,.item span{display:block}.item span{color:var(--dim)}
/* What is studied, the three other screens, and the topics. A circle is a card: empty when new, half full on its way, full when known well. */
.study{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.study button{border-radius:24px;padding:0 14px;font-weight:700}
.three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.three button{text-align:center;padding:8px 4px}
.dots{display:flex!important;flex-wrap:wrap;gap:4px;margin-top:8px}.dots i{width:12px;height:12px;border-radius:50%;border:2px solid var(--dim)}.dots .half{border-color:var(--ok);background:linear-gradient(var(--card) 50%,var(--ok) 50%)}.dots .full{border-color:var(--ok);background:var(--ok)}.gone{position:absolute;left:-9999px}
.card{display:grid;grid-template-columns:auto 1fr;gap:0 12px;align-items:center}.card i{grid-row:1/3;font-style:normal;font-weight:700;min-width:2.2em;line-height:2em;border-radius:1.2em;text-align:center;border:2px solid var(--dim)}.card .half{border-color:var(--ok);background:var(--okbg)}.card .full{border-color:var(--ok);background:var(--ok);color:var(--on)}
details{margin:12px 0;border:1px solid var(--line);border-radius:12px;background:var(--card);padding:0 14px}summary{min-height:48px;padding:11px 0;color:var(--accent)}ul{margin:0;padding:0 0 10px 18px}li{margin:6px 0}
input,textarea{width:100%;margin:8px 0}input:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:-1px}::placeholder{color:var(--dim);opacity:1}textarea{min-height:110px;resize:none}label{display:block;margin-top:12px}
.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px}.bar>*{flex:1;min-width:max-content}.bar>:first-child,.bar span span{white-space:nowrap}.bar>:nth-child(2){flex:none;min-width:min-content;max-width:46%;text-align:center;font-size:16px;line-height:1.3}.bar>:last-child,.bar>:last-child .link{text-align:right}
.ask{position:sticky;top:0;z-index:1;background:var(--bg);margin:0 -16px;padding:2px 16px 10px;font-weight:700}
.code{margin:0 -16px;background:var(--card);border:solid var(--line);border-width:1px 0;overflow-x:auto;font:var(--code,16px)/1.55 monospace}
.code>*{display:block;width:100%;white-space:pre;border:0;border-left:4px solid transparent;border-radius:0;background:none;font:inherit;padding:0 6px 0 10px;min-height:0}
.code>div:first-child{padding-top:6px}.code>div:last-child{padding-bottom:6px}.code>button{min-height:48px;padding-top:9px;padding-bottom:9px}.code>button+button{border-top:1px solid var(--line)}
.code>.on{background:var(--mark);border-left-color:var(--accent)}.code>.new{background:var(--mark)}.code>.given{color:var(--dim)}
/* The number of a step where the language does not work from the top down. */
.code>button{position:relative}.code>div+button{border-top:1px solid var(--line)}.code button>i{position:absolute;right:10px;top:9px;min-width:1.7em;border-radius:1em;text-align:center;font:700 15px/1.7 sans-serif;background:var(--accent);color:var(--on)}
.model{margin:0 0 4px;color:var(--dim)}.words{border:1px dashed var(--dim);border-radius:10px;padding:8px 12px;margin:8px 0 12px}.says{border-left:4px solid var(--num);padding-left:10px;margin:4px 0 12px}
.pic{margin:10px 0}.pic img{display:block;width:100%;max-width:480px;border:1px solid var(--line);border-radius:10px}.flip{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.flip button{text-align:center;padding:0}
.com,.pipe{color:var(--dim)}.str{color:var(--str)}.num{color:var(--num)}.fn{color:var(--fn)}.kw{color:var(--kw)}code{font:.94em monospace;color:var(--fn)}
.tabs{display:flex;flex-wrap:wrap;gap:0 16px}figure{margin:8px 0 12px;max-width:100%}figcaption{color:var(--dim);margin-bottom:4px}figcaption b{color:var(--ink);font-family:monospace}
.box{width:max-content;max-width:100%;overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:10px}
table{border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:.2em .8em;text-align:left;border-top:1px solid var(--line);white-space:pre}tr:first-child th{border-top:0}th{font:600 .9em monospace;color:var(--dim)}.r{text-align:right}.na{color:var(--dim);font-style:italic}.made{background:var(--mark)}.total td{font-weight:700}
/* "Write it" shows two or three tables, the code and the lines to tap on one screen, so everything stands closer there. */
.pair{gap:0 8px;font-size:15px;line-height:1.4}.pair table{font-size:1em}.pair figure{margin:4px 0 8px}.pair figcaption{width:min-content;min-width:100%;height:1lh;overflow:hidden;margin-bottom:2px}.pair i{display:inline-block;font-style:normal}.pair th,.pair td{padding:0 .4em}.pair th{font:600 1em sans-serif}.pair+.code{line-height:1.45;scroll-margin-bottom:0}.pair+.code>.on{scroll-margin:90px 0 8px}
.choice{text-align:center;font-size:20px;font-weight:700;min-height:52px;border:2px solid var(--accent);padding:8px;white-space:nowrap}.long .choice{white-space:normal;overflow-wrap:anywhere}
.line{white-space:pre;font:var(--line,16px)/1.4 monospace;border:2px solid var(--accent);padding:9px 10px;overflow:hidden}.code>.off{background:var(--nobg);border-left-color:var(--no)}.on i{font:17px sans-serif;color:var(--dim)}figure span{display:inline-block;margin-top:4px;padding:0 6px;border-radius:4px}
#dock>.two,.try.two{display:grid;gap:8px;grid-template-columns:1fr 1fr}#dock>.two button,.try button{text-align:center}#dock>.turn{grid-template-columns:auto 1fr}#b-before{min-width:64px;text-align:center;font-size:22px}.try{margin:16px 0 4px}.try:not(.two) button{width:100%}
/* A card that is read: where it stands, then the function and the code; why stands right below the code. */
#where{margin:0 0 2px;font-size:16px}.note{background:var(--card);border:1px solid var(--line)}.say.note b{font-size:inherit;margin:0}
.say{border-radius:12px;padding:10px 14px;margin:8px 0}.say b{font-size:20px;margin-right:4px}.say .top{display:block}.right{background:var(--okbg)}.right b{color:var(--ok)}.wrong{background:var(--nobg)}.wrong b{color:var(--no)}
.chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:14px -16px 10px;padding:0 16px}.chips::-webkit-scrollbar{display:none}.chips button{flex:none;border-radius:24px;padding:0 16px;scroll-margin:0 16px}.chips [aria-pressed=true],.study [aria-pressed=true],.flip [aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:var(--on)}
.probe{position:absolute;visibility:hidden;font:10px monospace}
dialog{border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);max-width:420px;width:calc(100% - 40px)}dialog::backdrop{background:#000a}dialog button{width:100%;margin:6px 0;text-align:center}
/* A card in the Feed: its code, why, and what the code gives. The frame around it is the reader's. */
.brief{color:var(--ink);font:16px/1.45 sans-serif}.brief .code{margin:8px -14px;background:var(--bg);line-height:1.5}.brief .code>div{padding:0 14px;border-left:0}.brief p{margin:8px 0;overflow-wrap:anywhere}.brief figure{margin:8px 0 0}.brief .wide{max-width:none;margin:0 -14px;width:auto;border-width:1px 0;border-radius:0}
`;
