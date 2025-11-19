const Service = require('node-windows').Service;
const path = require('path');

// Parse command line arguments
const args = process.argv.slice(2);
const command = args[0];

if (!command || (command !== 'install' && command !== 'uninstall')) {
  console.log('Usage:');
  console.log('  node install-service.js install   - Install the Windows service');
  console.log('  node install-service.js uninstall - Uninstall the Windows service');
  process.exit(1);
}

// Create a new service object
const svc = new Service({
  name: 'BarTenderPrintServer',
  description: 'BarTender Print Server - Local HTTP server for label printing integration',
  script: path.join(__dirname, 'server.js'),
  nodeOptions: [
    '--harmony',
    '--max_old_space_size=4096'
  ],
  env: [
    {
      name: 'NODE_ENV',
      value: 'production'
    }
  ],
  workingDirectory: __dirname,
  allowServiceLogon: true
});

// Listen for service installation
svc.on('install', function() {
  console.log('✓ Service installed successfully!');
  console.log('');
  console.log('Service Name: BarTenderPrintServer');
  console.log('Display Name: BarTenderPrintServer');
  console.log('Description: BarTender Print Server - Local HTTP server for label printing integration');
  console.log('');
  console.log('The service has been installed but is not yet started.');
  console.log('');
  console.log('To start the service now, run:');
  console.log('  net start BarTenderPrintServer');
  console.log('');
  console.log('Or use Services (services.msc) to start it manually.');
  console.log('');
  console.log('The service will automatically start on system boot.');
});

// Listen for service uninstallation
svc.on('uninstall', function() {
  console.log('✓ Service uninstalled successfully!');
  console.log('');
  console.log('The BarTender Print Server service has been removed from Windows.');
});

// Listen for service already installed
svc.on('alreadyinstalled', function() {
  console.log('! Service is already installed.');
  console.log('');
  console.log('To reinstall:');
  console.log('  1. Run: node install-service.js uninstall');
  console.log('  2. Wait for confirmation');
  console.log('  3. Run: node install-service.js install');
});

// Listen for service not found (when trying to uninstall)
svc.on('invalidinstallation', function() {
  console.log('! Service is not installed or installation is invalid.');
  console.log('');
  console.log('To install the service, run:');
  console.log('  node install-service.js install');
});

// Listen for errors
svc.on('error', function(err) {
  console.error('✗ Error:', err.message);
  console.error('');
  console.error('Common issues:');
  console.error('  - Make sure you are running as Administrator');
  console.error('  - Verify Node.js and npm are properly installed');
  console.error('  - Check that node-windows package is installed (npm install)');
  console.error('  - Ensure the service is stopped before uninstalling');
  process.exit(1);
});

// Execute the requested command
if (command === 'install') {
  console.log('Installing BarTender Print Server as Windows service...');
  console.log('');
  console.log('This may take a moment...');
  console.log('');

  // Check if running as administrator
  const isAdmin = require('os').userInfo().username !== process.env.USERNAME;
  if (!isAdmin) {
    console.warn('⚠ Warning: You may need to run this as Administrator');
    console.warn('  Right-click Command Prompt and select "Run as Administrator"');
    console.warn('');
  }

  svc.install();
} else if (command === 'uninstall') {
  console.log('Uninstalling BarTender Print Server Windows service...');
  console.log('');
  console.log('This may take a moment...');
  console.log('');

  // Try to stop the service first
  console.log('Attempting to stop the service...');
  try {
    const { execSync } = require('child_process');
    execSync('net stop BarTenderPrintServer', { stdio: 'ignore' });
    console.log('✓ Service stopped');
    console.log('');
  } catch (err) {
    console.log('Service was not running or already stopped');
    console.log('');
  }

  svc.uninstall();
}

// Handle process exit
process.on('exit', function(code) {
  if (code === 0) {
    console.log('Operation completed.');
  }
});
