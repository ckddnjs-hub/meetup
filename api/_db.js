// Vercel에 연결된 Supabase 접속. 서버 함수에서만 불러 쓴다.
import postgres from 'postgres';

if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL이 없습니다. Vercel의 Storage에서 Supabase를 연결하세요.');

export const sql = postgres(process.env.POSTGRES_URL, { ssl: 'require', prepare: false, max: 1 });
