import {spawnSync} from 'node:child_process';
if(process.env.VITE_SUPABASE_URL!=='https://zjgstfgiirgjssnihaam.supabase.co'||!process.env.VITE_SUPABASE_PUBLISHABLE_KEY)throw new Error('QA clone only');
const result=spawnSync('npm',['run','build'],{stdio:'inherit',env:process.env});
process.exit(result.status??1);
