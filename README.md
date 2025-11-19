# BarTender Print Server

A local HTTP server that receives label print requests from the BottlingApp web application (https://bottling.lawchemical.com) and triggers BarTender to print labels using command-line execution.

## Architecture

```
BottlingApp (Railway)                    Local Windows PC
https://bottling.lawchemical.com   →   http://localhost:3001
                                         ↓
                                    BarTender Print Server
                                         ↓
                                    BarTender 11.4
                                         ↓
                                    EPSON CW-C6500Au Printer
```

**This server runs LOCALLY on the Windows PC with BarTender installed, NOT on Railway.**

## Features

- RESTful API for label printing
- Automatic BarTender executable detection
- CSV-based data transfer to BarTender
- Comprehensive error handling and logging
- CORS support for web app integration
- Rate limiting (20 requests/minute per IP)
- Optional API key authentication
- Health check endpoint
- Test print functionality
- Windows service installation support

## Prerequisites

1. **Windows PC** - This server must run on the same Windows machine as BarTender
2. **Node.js 18 or higher** - [Download here](https://nodejs.org/)
3. **BarTender 11.4 Professional** - Must be installed and functional
4. **EPSON CW-C6500Au printer** (or compatible) - Configured in BarTender template
5. **BarTender template file** - "New LCP Format.btw" with correct database fields

## Installation

### 1. Install Node.js

Download and install Node.js LTS from https://nodejs.org/

Verify installation:
```cmd
node --version
npm --version
```

### 2. Clone or Download This Repository

```cmd
git clone https://github.com/lawchemical/bartender-print-server.git
cd bartender-print-server
```

Or download and extract the ZIP file to your desired location.

### 3. Install Dependencies

```cmd
npm install
```

This will install:
- express - Web server framework
- cors - Cross-origin resource sharing
- csv-writer - CSV file generation
- express-rate-limit - Rate limiting
- winston - Logging
- dotenv - Environment variables
- node-windows - Windows service support

### 4. Configure the Server

Edit `config.json` and update the following:

#### A. Update BarTender Template Path

Replace `[Username]` with your actual Windows username:

```json
"templatePath": "C:\\Users\\YourActualUsername\\OneDrive - Peach State Candle Supply\\Label Databases\\New LCP Format.btw"
```

**How to find your username:**
- Open Command Prompt
- Type: `echo %USERNAME%`

**If not using OneDrive**, use a local path:
```json
"templatePath": "C:\\BarTender\\Templates\\New LCP Format.btw"
```

**Important:** Use double backslashes (`\\`) in JSON paths!

#### B. Verify BarTender Executable Path

The server will automatically search these locations:
- `C:\Program Files\Seagull\BarTender 11.4\bartend.exe`
- `C:\Program Files (x86)\Seagull\BarTender 11.4\bartend.exe`
- `C:\Program Files\Seagull\BarTender\bartend.exe`

If BarTender is installed elsewhere, update `bartenderPath` in `config.json`.

**How to find BarTender install path:**
1. Right-click BarTender shortcut
2. Click "Open file location"
3. Copy the full path to `bartend.exe`

#### C. Verify Printer Name

Ensure the printer name matches your system exactly:

```json
"printerName": "EPSON CW-C6500Au"
```

**How to find your printer name:**
1. Open Control Panel > Devices and Printers
2. Find your printer
3. Copy the exact name (case-sensitive)

#### D. Optional: Set API Key

For added security, set an API key:

```json
"apiKey": "your-secure-random-key-here"
```

Generate a secure key in PowerShell:
```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | % {[char]$_})
```

Or leave as `null` to disable API key requirement.

#### E. Configure Allowed Origins

Update if your BottlingApp is at a different URL:

```json
"allowedOrigins": [
  "https://bottling.lawchemical.com",
  "http://localhost:8080"
]
```

### 5. Optional: Environment Variables

Create a `.env` file (copy from `.env.example`):

```
PRINT_SERVER_API_KEY=your-api-key-here
BARTENDER_PATH=C:\Program Files\Seagull\BarTender 11.4\bartend.exe
TEMPLATE_PATH=C:\Users\YourName\OneDrive\...\New LCP Format.btw
PRINTER_NAME=EPSON CW-C6500Au
```

Environment variables override `config.json` settings.

## Usage

### Start the Server

```cmd
npm start
```

You should see:
```
======================================================================
BarTender Print Server Started
======================================================================
Server listening on port 3001
BarTender executable: C:\Program Files\Seagull\BarTender 11.4\bartend.exe
Template path: C:\Users\...\New LCP Format.btw
Printer: EPSON CW-C6500Au
API key required: No (optional)
Allowed origins: https://bottling.lawchemical.com, http://localhost:8080
======================================================================
```

### Test the Server

#### 1. Health Check

Open browser or use curl:

```cmd
curl http://localhost:3001/api/health
```

Response should show all checks passing:
```json
{
  "success": true,
  "status": "running",
  "bartenderAvailable": true,
  "checks": {
    "barTenderExecutable": { "found": true },
    "template": { "found": true },
    "printer": { "configured": "EPSON CW-C6500Au" }
  }
}
```

#### 2. Test Print

```cmd
curl http://localhost:3001/api/test-print
```

Or if API key is enabled:
```cmd
curl -H "x-api-key: your-api-key" http://localhost:3001/api/test-print
```

This will print a sample label with dummy data to verify everything works.

#### 3. Print Custom Label

```cmd
curl -X POST http://localhost:3001/api/print-label ^
  -H "Content-Type: application/json" ^
  -H "x-api-key: your-api-key" ^
  -d "{\"workOrderNumber\":\"WO-TEST-001\",\"itemCount\":\"1 of 1\",\"itemName\":\"Test Product\",\"itemCode\":\"TEST-SKU\",\"packagingType\":\"55gal Drum\",\"netWeight\":\"460 lbs\",\"lotNumber\":\"LCP0000001\",\"shippingAddress\":{\"company\":\"Test Company\",\"address1\":\"123 Main St\",\"address2\":\"\",\"city\":\"Atlanta\",\"state\":\"GA\",\"zip\":\"30301\"},\"contactName\":\"John Doe\",\"contactNumber\":\"555-1234\",\"isFlammable\":false}"
```

## API Reference

### POST /api/print-label

Prints a label with provided data.

**Headers:**
- `Content-Type: application/json`
- `x-api-key: your-api-key` (if API key is configured)

**Request Body:**
```json
{
  "workOrderNumber": "WO-140-1",
  "itemCount": "1 of 1",
  "itemName": "Product Name",
  "itemCode": "SKU-12345",
  "packagingType": "55gal Drum",
  "netWeight": "460 lbs",
  "lotNumber": "LCP0000048",
  "shippingAddress": {
    "company": "Customer Company Inc.",
    "address1": "123 Main Street",
    "address2": "Suite 100",
    "city": "Atlanta",
    "state": "GA",
    "zip": "30301"
  },
  "contactName": "John Doe",
  "contactNumber": "555-123-4567",
  "isFlammable": true
}
```

**Response (Success):**
```json
{
  "success": true,
  "message": "Label printed successfully",
  "jobId": "JOB-1234567890-abc123",
  "workOrderNumber": "WO-140-1",
  "bartenderOutput": "Print job completed"
}
```

**Response (Error):**
```json
{
  "success": false,
  "message": "Error description",
  "error": "Detailed error message",
  "jobId": "JOB-1234567890-abc123",
  "bartenderOutput": "BarTender error output"
}
```

### GET /api/health

Returns server health status and configuration check.

**Response:**
```json
{
  "success": true,
  "status": "running",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "version": "1.0.0",
  "bartenderAvailable": true,
  "checks": {
    "barTenderExecutable": {
      "found": true,
      "path": "C:\\Program Files\\Seagull\\BarTender 11.4\\bartend.exe"
    },
    "template": {
      "found": true,
      "path": "C:\\Users\\...\\New LCP Format.btw"
    },
    "printer": {
      "configured": "EPSON CW-C6500Au"
    }
  }
}
```

### GET /api/test-print

Prints a test label with sample data.

**Headers:**
- `x-api-key: your-api-key` (if API key is configured)

**Response:**
```json
{
  "success": true,
  "message": "Test label printed successfully",
  "jobId": "JOB-1234567890-abc123",
  "sampleData": { ... },
  "bartenderOutput": "Print completed"
}
```

## Running on Windows Startup

### Option 1: Windows Service (Recommended)

Install as a Windows service that starts automatically:

```cmd
npm run install-service
```

The service will:
- Start automatically when Windows boots
- Restart automatically if it crashes
- Run in the background
- Appear in Windows Services as "BarTenderPrintServer"

**Manage the service:**

Start:
```cmd
net start BarTenderPrintServer
```

Stop:
```cmd
net stop BarTenderPrintServer
```

Uninstall:
```cmd
npm run uninstall-service
```

View in Services:
- Press `Win + R`
- Type `services.msc`
- Find "BarTenderPrintServer"

### Option 2: Task Scheduler

1. Open Task Scheduler
2. Create Basic Task
3. Name: "BarTender Print Server"
4. Trigger: "When the computer starts"
5. Action: "Start a program"
6. Program: `C:\Program Files\nodejs\node.exe`
7. Arguments: `C:\path\to\bartender-print-server\server.js`
8. Start in: `C:\path\to\bartender-print-server`

### Option 3: Startup Folder

Create a batch file `start-print-server.bat`:

```batch
@echo off
cd C:\path\to\bartender-print-server
node server.js
```

1. Press `Win + R`
2. Type `shell:startup`
3. Copy `start-print-server.bat` to the startup folder

## Integrating with BottlingApp

Add this function to your BottlingApp frontend (e.g., in `production.html`):

```javascript
async function printBatchLabel(batchData) {
  try {
    const labelData = {
      workOrderNumber: batchData.workOrderNumber,
      itemCount: "1 of 1",
      itemName: batchData.productName,
      itemCode: batchData.productSku,
      packagingType: batchData.batchSize >= 250 ? "275gal Tote" : "55gal Drum",
      netWeight: Math.round(batchData.batchSize * 8.345) + " lbs",
      lotNumber: batchData.batchNumber,
      shippingAddress: {
        company: batchData.customerName,
        address1: batchData.address1 || "",
        address2: batchData.address2 || "",
        city: batchData.city || "",
        state: batchData.state || "",
        zip: batchData.zip || ""
      },
      contactName: batchData.contactName || "",
      contactNumber: batchData.contactPhone || "",
      isFlammable: batchData.isFlammable || false
    };

    const response = await fetch('http://localhost:3001/api/print-label', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'your-api-key-here'  // If API key is enabled
      },
      body: JSON.stringify(labelData)
    });

    const result = await response.json();

    if (result.success) {
      console.log('✓ Label printed:', result.jobId);
      return true;
    } else {
      console.error('✗ Print failed:', result.message);
      alert('Label print failed: ' + result.message);
      return false;
    }
  } catch (error) {
    console.error('✗ Print error:', error);
    alert('Could not connect to print server. Is it running?');
    return false;
  }
}
```

Call this function after creating a batch:

```javascript
// After batch is created successfully:
await printBatchLabel({
  workOrderNumber: workOrder.work_order_number,
  productName: workOrder.product_name,
  productSku: workOrder.product_sku,
  batchNumber: newBatch.batch_number,
  batchSize: workOrder.batch_size_gallons,
  customerName: order.customer_name,
  // ... other fields
});
```

## CSV Field Mapping

| JSON Field | BarTender Field |
|------------|-----------------|
| itemName | Sheet1.Item Name |
| itemCode | Sheet1.Item Code |
| packagingType | Sheet1.Packaging Type |
| netWeight | Sheet1.Net Weight Pounds |
| shippingAddress.company | Sheet2.Company |
| shippingAddress.address1 | Sheet2.Address 1 |
| shippingAddress.address2 | Sheet2.Address 2 |
| city, state, zip (combined) | Sheet2.City, State |
| shippingAddress.zip | Sheet2.Zip Code |
| contactName | Sheet2.Contact Name |
| contactNumber | Sheet2.Contact Number |
| workOrderNumber | P.O.# |
| lotNumber | Lot Number |
| itemCount | Item Count |

**Note:** The "City, State" field in BarTender receives the value formatted as: "City, State, Zip"

## Logging

All print jobs are logged to: `logs\print-history.log`

Log format:
```
[2024-01-15 10:30:45] INFO: JOB-123 | WO-140-1 | SUCCESS | Label printed successfully
[2024-01-15 10:31:22] ERROR: JOB-124 | WO-140-2 | ERROR | Template file not found
```

Logs automatically rotate:
- Maximum file size: 10 MB
- Maximum files kept: 30
- Old logs are automatically deleted

View logs:
```cmd
type logs\print-history.log
```

Or use a text editor to open `logs\print-history.log`.

## Troubleshooting

### BarTender executable not found

**Problem:** Server can't find `bartend.exe`

**Solution:**
1. Verify BarTender is installed
2. Find the actual installation path:
   - Right-click BarTender shortcut
   - Click "Open file location"
   - Note the path to `bartend.exe`
3. Update `bartenderPath` in `config.json` with the correct path

### Template file not found

**Problem:** Template path is invalid or file doesn't exist

**Solution:**
1. Verify the template file exists at the path in `config.json`
2. If using OneDrive:
   - Ensure files are synced locally (not "Files On-Demand")
   - Right-click the file > "Always keep on this device"
3. Check that `[Username]` was replaced with your actual Windows username
4. Verify path uses double backslashes (`\\`) in JSON

### Printer not found or offline

**Problem:** Print job fails with printer error

**Solution:**
1. Open Control Panel > Devices and Printers
2. Verify printer name matches `config.json` exactly (case-sensitive)
3. Ensure printer is online and shows "Ready"
4. Try test print from BarTender directly
5. Check printer has paper and ribbon loaded

### CORS errors from web application

**Problem:** Browser blocks requests with CORS error

**Solution:**
1. Verify `https://bottling.lawchemical.com` is in `allowedOrigins` in `config.json`
2. Ensure URL matches exactly (https vs http, www vs non-www)
3. Restart print server after config changes
4. Check browser console for specific CORS error message

### API key rejected (401 Unauthorized)

**Problem:** Requests fail with 401 error

**Solution:**
1. Include header: `x-api-key: your-api-key`
2. Ensure API key matches value in `config.json`
3. Or set `"apiKey": null` in `config.json` to disable API key requirement

### Rate limit exceeded (429 Too Many Requests)

**Problem:** Too many requests error

**Solution:**
1. Default limit is 20 requests per minute per IP
2. Adjust `rateLimitMax` in `config.json` to increase
3. Adjust `rateLimitWindowMs` to change time window
4. Restart server after changes

### Cannot connect to server

**Problem:** Web app shows connection error

**Solution:**
1. Verify print server is running: `http://localhost:3001/api/health`
2. Check Windows Firewall allows port 3001
3. If running as service, check service is started in `services.msc`
4. Check logs for startup errors

### OneDrive sync issues

**Problem:** Template file not found despite correct path

**Solution:**
1. Open OneDrive settings
2. Disable "Files On-Demand" OR
3. Right-click template file > "Always keep on this device"
4. Wait for file to sync completely (green checkmark icon)
5. Restart print server

## Configuration Reference

### config.json

```json
{
  "port": 3001,                    // HTTP server port
  "bartenderPath": "...",          // Path to bartend.exe
  "templatePath": "...",           // Path to .btw template file
  "printerName": "...",            // Printer name (from Windows)
  "allowedOrigins": [...],         // CORS allowed origins
  "apiKey": null,                  // API key (null = disabled)
  "tempDirectory": "%TEMP%\\...",  // Temp CSV files location
  "logDirectory": "./logs",        // Log files location
  "rateLimitMax": 20,              // Max requests per window
  "rateLimitWindowMs": 60000       // Rate limit window (ms)
}
```

### Environment Variables (.env)

```
PRINT_SERVER_API_KEY=your-key
BARTENDER_PATH=C:\...
TEMPLATE_PATH=C:\...
PRINTER_NAME=EPSON CW-C6500Au
PORT=3001
```

## Security Recommendations

1. **Use API Key** - Set a strong random API key in production
2. **Firewall Rules** - Only allow connections from localhost or trusted IPs
3. **Keep Updated** - Regularly update Node.js and dependencies:
   ```cmd
   npm update
   ```
4. **Monitor Logs** - Regularly check logs for unauthorized access attempts
5. **Restrict CORS** - Only add necessary origins to `allowedOrigins`

## Support

For issues or questions:

1. Check logs: `logs\print-history.log`
2. Verify configuration: `http://localhost:3001/api/health`
3. Test with sample data: `http://localhost:3001/api/test-print`
4. Review this README's troubleshooting section
5. Check BarTender can print manually

## Project Structure

```
bartender-print-server/
├── server.js              # Main Express application
├── config.json            # Configuration file
├── package.json           # Node.js dependencies
├── .env.example           # Example environment variables
├── .gitignore            # Git ignore rules
├── install-service.js     # Windows service installer
├── README.md             # This file
├── QUICKSTART.md         # Quick setup guide
├── logs/                 # Print history logs (git-ignored)
└── temp/                 # Temporary CSV files (git-ignored)
```

## License

MIT

## GitHub Repository

https://github.com/lawchemical/bartender-print-server
