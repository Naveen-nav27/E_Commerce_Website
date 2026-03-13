
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

// Read config from file
const configContent = fs.readFileSync('c:/Users/mrnav/OneDrive/Desktop/E_Commerce/supabase-config.js', 'utf8');
const urlMatch = configContent.match(/supabaseUrl\s*=\s*['"](.*)['"]/);
const keyMatch = configContent.match(/supabaseAnonKey\s*=\s*['"](.*)['"]/);

if (!urlMatch || !keyMatch) {
    console.error('Could not find Supabase config');
    process.exit(1);
}

const supabase = createClient(urlMatch[1], keyMatch[1]);

async function checkOrders() {
    const { data, error } = await supabase.from('orders').select('id, status, customer_name, created_at').limit(10);
    if (error) {
        console.error('Error fetching orders:', error);
    } else {
        console.log('Recent Orders:');
        console.table(data);
    }
}

checkOrders();
