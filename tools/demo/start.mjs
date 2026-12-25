// The entry of the demo build (vite.demo.config.ts), in place of src/main.tsx. The order matters:
// fetch is replaced and signed in before the page's first request. Both imports are static, so
// the page's styles stay in the entry's stylesheet, as in the real build.
import "./fetch.mjs";
import "../../src/main.tsx";
