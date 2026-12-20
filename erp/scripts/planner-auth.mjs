// Pages functions are bundled after Vite. Copy the existing public project
// settings only, never the service key or other deployment secrets.
import {loadEnv} from 'vite'
import {writeFileSync} from 'node:fs'
const {VITE_SUPABASE_URL:url,VITE_SUPABASE_ANON_KEY:key}=loadEnv('production',process.cwd(),'VITE_SUPABASE_')
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)||!key)throw Error('Missing public auth settings')
if(!key.startsWith('sb_publishable_') && JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role!=='anon')throw Error('Only an anonymous Supabase key may be used')
writeFileSync('src/planner/auth.generated.json',JSON.stringify({url:url.replace(/\/$/,''),key}))
