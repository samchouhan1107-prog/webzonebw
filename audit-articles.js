// Article structure audit script
// This will analyze all articles for consistent button functionality

const articles = [
    'webzonebw-studio-lenses-creative-experience',
    'hardware-troubleshooting', 
    'powershell-it-automation',
    'network-infrastructure-fundamentals',
    'network-monitoring-observability',
    'identity-and-access-management',
    'systems-integration-guide',
    'cybersecurity-incident-response',
    'web-performance-optimization',
    'server-security-hardening',
    'modern-css-layout-techniques',
    'windows-network-troubleshooting',
    'router-gateway-traffic-management'
];

console.log('=== Article Button Functionality Audit ===');
console.log('');

articles.forEach(article => {
    const filePath = `c:\\Users\\HP\\Downloads\\WebZoneBW.in\\articles\\${article}\\index.html`;
    
    try {
        const content = fs.readFileSync(filePath, 'utf8');
        
        // Check for article action bar
        const hasActionBar = content.includes('id="articleActionBar"');
        const hasReadBtn = content.includes('id="articleReadAloudBtn"');
        const hasShareBtn = content.includes('id="articleShareBtn"');
        const hasStatus = content.includes('id="articleActionStatus"');
        
        // Check content structure
        const hasArticleBody = content.includes('class="article-body"');
        const hasArticleContent = content.includes('class="article-content"');
        const hasArticleTag = content.includes('<article');
        const hasSections = content.includes('<section');
        
        console.log(`${article}:`);
        console.log(`  Action Bar: ${hasActionBar ? '✓' : '✗'}`);
        console.log(`  Read Button: ${hasReadBtn ? '✓' : '✗'}`);
        console.log(`  Share Button: ${hasShareBtn ? '✓' : '✗'}`);
        console.log(`  Status Element: ${hasStatus ? '✓' : '✗'}`);
        console.log(`  Structure: ${hasArticleBody ? '.article-body' : hasArticleContent ? '.article-content' : hasSections ? 'sections-only' : 'unknown'}`);
        console.log('');
    } catch (error) {
        console.log(`${article}: File not found or error reading`);
        console.log('');
    }
});