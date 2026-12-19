'use strict';

/*
 * 在 Node 中复用浏览器端的规则引擎。
 * 核心模块都是挂在 window.Xiangqi 下的经典脚本，这里把 globalThis 当作 window 加载。
 */
const path = require('node:path');

globalThis.window = globalThis;

for (const name of ['constants', 'board', 'rules', 'notation', 'game', 'flip']) {
  require(path.join(__dirname, '..', 'src', `${name}.js`));
}

module.exports = globalThis.Xiangqi;
