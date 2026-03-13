// Supabase Configuration
// Note: In a production environment, avoid exposing keys in client-side code.
// For static HTML/JS, we initialize the client directly here.

const SUPABASE_URL = 'https://yfsuynfyeqegkraazaqj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlmc3V5bmZ5ZXFlZ2tyYWF6YXFqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzNjQ3NDEsImV4cCI6MjA4ODk0MDc0MX0.n-0sY4Mm-Uk0pr0TBDBtmg7b26ZEFsoi-Iy902_u_uE';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
