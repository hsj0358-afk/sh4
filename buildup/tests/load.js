'use strict';
for (const f of ['core', 'skill', 'tactics', 'trans', 'sim', 'scene', 'team', 'review']) require('../js/' + f + '.js');
module.exports = globalThis.BU;
