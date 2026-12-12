const browserGlobals = [
 'window','document','navigator','location','history','localStorage','sessionStorage','confirm','matchMedia',
 'Option','MutationObserver','ResizeObserver','Worker','requestAnimationFrame','cancelAnimationFrame',
 'self','Notification','setInterval','clearInterval','setTimeout','clearTimeout','performance','Date',
 'URL','URLSearchParams','crypto','fetch','AbortController','AbortSignal','structuredClone','console',
 'CustomEvent','Event','EventTarget','Blob','queueMicrotask','Intl','TextEncoder','TextDecoder','atob','btoa'
];

export default [
 {files:['src/**/*.js'], languageOptions:{globals:Object.fromEntries(browserGlobals.map(name=>[name,'readonly']))},rules:{'no-undef':'error'}},

  { ignores: ['vendor/**', 'reports/**', '.test-artifacts/**', 'src/upstream.js', 'src/dungeon-observed-worker.js', 'src/character-import.user.js'] },
  { files: ['**/*.{js,mjs}'], rules: {
    'no-unused-vars': ['error',{args:'none',caughtErrors:'none',ignoreRestSiblings:true}],
    'no-dupe-keys':'error','no-const-assign':'error','no-unreachable':'error',
    'no-import-assign':'error','no-dupe-args':'error','no-func-assign':'error'
  }}
];
