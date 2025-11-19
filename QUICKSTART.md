# Quick Start Guide

## Initial Setup (5 minutes)

### 1. Install Dependencies
```bash
cd C:\bartender-print-server
npm install
```

### 2. Configure Paths

Edit `config.json`:

1. **Replace [Username]** in template path:
   ```json
   "templatePath": "C:\\Users\\YOUR_USERNAME_HERE\\OneDrive - Peach State Candle Supply\\Label Databases\\New LCP Format.btw"
   ```

2. **Set a secure API key:**
   ```json
   "apiKey": "your-secure-random-key-here"
   ```

### 3. Test Configuration
```bash
npm start
```

Visit: http://localhost:3001/api/health

Should show all checks passing (green).

### 4. Test Print
```bash
curl -X POST http://localhost:3001/api/test-print -H "x-api-key: your-api-key"
```

A test label should print.

## Production Setup

### Install as Windows Service
```bash
npm run install-service
net start BarTenderPrintServer
```

## Verify Service is Running

Check: http://localhost:3001/api/health

## Configure Web Application

In your web application (https://bottling.lawchemical.com), configure:

- **API URL:** `http://localhost:3001/api/print-label`
- **API Key:** (same as in config.json)
- **Method:** POST
- **Content-Type:** application/json

## API Request Example

```javascript
fetch('http://localhost:3001/api/print-label', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'your-api-key'
  },
  body: JSON.stringify({
    workOrderNumber: "WO-140-1",
    itemCount: "1 of 1",
    itemName: "Product Name",
    itemCode: "SKU-12345",
    packagingType: "55gal Drum",
    netWeight: "460 lbs",
    lotNumber: "LCP0000048",
    shippingAddress: {
      company: "Company Name",
      address1: "123 Street",
      address2: "Suite 100",
      city: "Atlanta",
      state: "GA",
      zip: "30301"
    },
    contactName: "John Doe",
    contactNumber: "555-1234",
    isFlammable: true
  })
})
.then(res => res.json())
.then(data => console.log(data));
```

## Troubleshooting

**Server won't start?**
- Check config.json syntax (must be valid JSON)
- Verify all paths exist
- Run as Administrator

**Print not working?**
- Check logs: `C:\bartender-print-server\logs\print-history.log`
- Verify printer is online
- Test BarTender manually

**Can't connect from web app?**
- Check firewall allows port 3001
- Verify CORS origin in config.json
- Check API key matches

## Common Commands

```bash
# Start server manually
npm start

# Install as service
npm run install-service

# Uninstall service
npm run uninstall-service

# Start service
net start BarTenderPrintServer

# Stop service
net stop BarTenderPrintServer

# View logs
type logs\print-history.log
```

## Need Help?

See full documentation in README.md
