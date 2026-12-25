'use strict';
for (const f of ['core', 'tactics', 'sim', 'review']) require('../js/' + f + '.js');
module.exports = globalThis.BU;
