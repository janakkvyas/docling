'use strict';
// Test entry point only. Node 22 runs a directory given to `node --test lib/` as a module, which resolves to this
// file; it loads the test suites. The library itself is lib/translit.js (load that file, not this directory).
require('./translit.test.js');
require('./roman-guide.test.js');
