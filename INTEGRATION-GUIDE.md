# BarTender Print Server Integration Guide

## Overview

This document explains how to integrate the BarTender Print Server with the BottlingApp (https://bottling.lawchemical.com).

## Integration Points

### 1. Where Labels Are Printed

Labels should be printed automatically when batches are created in the **Production Station**.

**File:** `/public/production.html`
**Function:** `createBatch()` (line ~916)
**Trigger:** When "Complete & Create Batch" button is clicked

### 2. Required Data Flow

```
BottlingApp (production.html)
    ↓
    Create Batch → Generate Label Data
    ↓
    POST to http://localhost:3001/api/print-label
    ↓
    BarTender Print Server → BarTender → Printer
```

## Implementation Steps

### Step 1: Deploy Print Server on Production Machine

The print server **MUST** run on the same Windows machine as BarTender.

1. Copy `C:\bartender-print-server\` to the production machine
2. Install Node.js on that machine
3. Run `npm install` in the directory
4. Configure `config.json` (see configuration section below)
5. Install as Windows service: `npm run install-service`

### Step 2: Configure Print Server

Edit `C:\bartender-print-server\config.json`:

```json
{
  "server": {
    "port": 3001,
    "allowedOrigins": [
      "https://bottling.lawchemical.com",
      "http://localhost:3000"  // For local testing
    ]
  },
  "bartender": {
    "executablePath": "C:\\Program Files\\Seagull\\BarTender 11.4\\bartend.exe",
    "templatePath": "C:\\Users\\ActualUsername\\OneDrive - Peach State Candle Supply\\Label Databases\\New LCP Format.btw",
    "printerName": "EPSON CW-C6500Au",
    "timeout": 30000
  },
  "security": {
    "apiKey": "CHANGE-THIS-TO-SECURE-RANDOM-KEY",
    "requireApiKey": true,
    "rateLimit": {
      "windowMs": 60000,
      "max": 10
    }
  }
}
```

**Important:**
- Replace `ActualUsername` with Windows username
- Generate a secure API key
- Verify BarTender executable path
- Ensure printer name matches exactly

### Step 3: Add Print Function to BottlingApp

Add this function to `/public/production.html` after the `createBatch()` function:

```javascript
// Print Batch Label to BarTender
async function printBatchLabel(batchData, workOrder, orderData) {
  try {
    // Prepare label data in the format expected by print server
    const labelData = {
      workOrderNumber: workOrder.work_order_number || `WO-${workOrder.id}`,
      itemCount: "1 of 1",  // Adjust if multiple labels per batch
      itemName: workOrder.product_name || "Product",
      itemCode: workOrder.product_sku || orderData?.items?.[0]?.product_sku || "",
      packagingType: determinePackagingType(workOrder.batch_size_gallons),
      netWeight: calculateNetWeight(workOrder.batch_size_gallons) + " lbs",
      lotNumber: batchData.batch_number,
      shippingAddress: {
        company: orderData?.customer_name || "Law Chemical",
        address1: orderData?.shipping_address?.address1 || "",
        address2: orderData?.shipping_address?.address2 || "",
        city: orderData?.shipping_address?.city || "",
        state: orderData?.shipping_address?.state || "",
        zip: orderData?.shipping_address?.zip || ""
      },
      contactName: orderData?.contact_name || "",
      contactNumber: orderData?.contact_phone || "",
      isFlammable: workOrder.is_flammable || false
    };

    // Call print server
    const printResponse = await fetch('http://localhost:3001/api/print-label', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'YOUR-API-KEY-HERE'  // Match config.json
      },
      body: JSON.stringify(labelData)
    });

    const printResult = await printResponse.json();

    if (printResult.success) {
      console.log('✓ Label printed successfully:', printResult.jobId);
      showAlert('Batch created and label printed!', 'success');
      return true;
    } else {
      console.error('✗ Label print failed:', printResult.message);
      showAlert(`Batch created but label print failed: ${printResult.message}`, 'warning');
      return false;
    }
  } catch (error) {
    console.error('✗ Label print error:', error);
    showAlert(`Batch created but label print failed: ${error.message}`, 'warning');
    return false;
  }
}

// Helper: Determine packaging type based on batch size
function determinePackagingType(gallons) {
  if (gallons >= 250) return "275gal Tote";
  if (gallons >= 40) return "55gal Drum";
  if (gallons >= 5) return "5gal Pail";
  return "Container";
}

// Helper: Calculate net weight
function calculateNetWeight(gallons) {
  // Approximate weight: 8.345 lbs/gallon (water weight)
  // Adjust based on product density if needed
  return Math.round(gallons * 8.345);
}
```

### Step 4: Modify createBatch() Function

Update the `createBatch()` function in `/public/production.html` (around line 916):

**Find this section (after batch is created successfully):**

```javascript
if (batchRes.ok) {
  const newBatch = await batchRes.json();

  // Update work order status to completed
  const statusRes = await fetch(`${API_URL}/api/production/work-orders/${currentWorkOrder.id}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' })
  });

  if (statusRes.ok) {
    showAlert('✓ Batch created successfully!', 'success');
    // ... rest of code
  }
}
```

**Add print label call after batch creation:**

```javascript
if (batchRes.ok) {
  const newBatch = await batchRes.json();

  // Update work order status to completed
  const statusRes = await fetch(`${API_URL}/api/production/work-orders/${currentWorkOrder.id}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' })
  });

  if (statusRes.ok) {
    // ✨ NEW: Print batch label
    try {
      // Fetch order data for shipping address
      const orderRes = await fetch(`${API_URL}/admin/orders/${currentWorkOrder.order_id}`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      const orderData = orderRes.ok ? await orderRes.json() : null;

      // Print the label
      await printBatchLabel(newBatch, currentWorkOrder, orderData);
    } catch (printErr) {
      console.error('Label print error:', printErr);
      // Continue even if print fails - batch was still created
    }

    showAlert('✓ Batch created successfully!', 'success');
    // ... rest of code
  }
}
```

### Step 5: Configure API Key in BottlingApp

1. Add API key to BottlingApp configuration
2. Replace `'YOUR-API-KEY-HERE'` in the print function with the actual API key from `config.json`
3. Consider storing it in a config file or environment variable

**Option A: Store in JavaScript const**

```javascript
const PRINT_SERVER_API_KEY = 'your-secure-api-key';  // Match config.json

// Then in printBatchLabel():
'x-api-key': PRINT_SERVER_API_KEY
```

**Option B: Store in server-side config** (recommended)

Create an endpoint in `server.js` that returns config:

```javascript
app.get('/api/config/print-server', (req, res) => {
  res.json({
    url: process.env.PRINT_SERVER_URL || 'http://localhost:3001',
    apiKey: process.env.PRINT_SERVER_API_KEY
  });
});
```

## Data Mapping Reference

| BottlingApp Data | Print Server Field | BarTender Field |
|------------------|-------------------|-----------------|
| work_order_number | workOrderNumber | P.O.# |
| batch_number | lotNumber | Lot Number |
| product_name | itemName | Sheet1.Item Name |
| product_sku | itemCode | Sheet1.Item Code |
| batch_size_gallons → packaging | packagingType | Sheet1.Packaging Type |
| batch_size_gallons * 8.345 | netWeight | Sheet1.Net Weight Pounds |
| customer_name | shippingAddress.company | Sheet2.Company |
| shipping_address.address1 | shippingAddress.address1 | Sheet2.Address 1 |
| shipping_address.address2 | shippingAddress.address2 | Sheet2.Address 2 |
| shipping_address.city | shippingAddress.city | Sheet2.City, State |
| shipping_address.state | shippingAddress.state | Sheet2.City, State |
| shipping_address.zip | shippingAddress.zip | Sheet2.Zip Code |
| contact_name | contactName | Sheet2.Contact Name |
| contact_phone | contactNumber | Sheet2.Contact Number |
| - | itemCount | Item Count |
| is_flammable | isFlammable | (Used for 1170 hazard sign) |

## Testing

### 1. Test Print Server Locally

```bash
cd C:\bartender-print-server
npm start

# In another terminal:
curl -X POST http://localhost:3001/api/test-print -H "x-api-key: your-api-key"
```

### 2. Test from BottlingApp (Browser Console)

```javascript
fetch('http://localhost:3001/api/print-label', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'your-api-key'
  },
  body: JSON.stringify({
    workOrderNumber: "WO-TEST-001",
    itemCount: "1 of 1",
    itemName: "Test Product",
    itemCode: "TEST-SKU",
    packagingType: "55gal Drum",
    netWeight: "460 lbs",
    lotNumber: "BATCH-2024-001",
    shippingAddress: {
      company: "Test Company",
      address1: "123 Test St",
      address2: "",
      city: "Atlanta",
      state: "GA",
      zip: "30301"
    },
    contactName: "John Doe",
    contactNumber: "555-1234",
    isFlammable: false
  })
})
.then(r => r.json())
.then(console.log);
```

### 3. Test End-to-End

1. Start print server: `net start BarTenderPrintServer`
2. Open BottlingApp: https://bottling.lawchemical.com
3. Navigate to Production Station
4. Scan/lookup a work order
5. Complete production and create batch
6. Verify label prints automatically

## Troubleshooting

### Labels Not Printing

1. **Check print server status:**
   ```
   http://localhost:3001/api/health
   ```

2. **Check browser console for errors:**
   - Press F12 in browser
   - Look for fetch errors or CORS issues

3. **Verify CORS is configured:**
   - Print server must allow `https://bottling.lawchemical.com`

4. **Check API key:**
   - Must match between BottlingApp and `config.json`

5. **Verify BarTender template:**
   - Template file must exist at configured path
   - Field names must match CSV headers exactly

### CORS Errors

If you see "blocked by CORS policy":

1. Ensure print server `config.json` includes:
   ```json
   "allowedOrigins": ["https://bottling.lawchemical.com"]
   ```

2. Restart print server after config changes

### Template Not Found

1. Verify template path in `config.json`
2. If using OneDrive, ensure file is synced locally (not cloud-only)
3. Check Windows username in path is correct

## Production Deployment Checklist

- [ ] Print server installed on machine with BarTender
- [ ] Node.js 18+ installed
- [ ] Dependencies installed (`npm install`)
- [ ] `config.json` configured with correct paths
- [ ] Secure API key generated and configured
- [ ] BarTender template exists and tested
- [ ] Printer is online and configured
- [ ] Windows service installed (`npm run install-service`)
- [ ] Service starts on boot
- [ ] Health check returns 200 OK
- [ ] Test print successful
- [ ] BottlingApp code updated with print integration
- [ ] API key added to BottlingApp configuration
- [ ] End-to-end test successful

## Support

For issues:

1. Check print server logs: `C:\bartender-print-server\logs\print-history.log`
2. Check browser console (F12) for JavaScript errors
3. Test print server health endpoint
4. Verify BarTender can print manually with same data

## Security Notes

- API key should be kept secure and not committed to git
- Consider using environment variables for API key
- Print server should only be accessible from localhost or trusted IPs
- Use firewall rules to restrict access to port 3001
