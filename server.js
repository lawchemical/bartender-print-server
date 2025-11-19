const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const rateLimit = require('express-rate-limit');
const winston = require('winston');
require('dotenv').config();

// Load configuration
const configPath = path.join(__dirname, 'config.json');
let config;
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
  console.error('Error loading config.json:', error.message);
  process.exit(1);
}

// Override with environment variables if present
config.port = process.env.PORT || config.port;
config.bartenderPath = process.env.BARTENDER_PATH || config.bartenderPath;
config.templatePath = process.env.TEMPLATE_PATH || config.templatePath;
config.printerName = process.env.PRINTER_NAME || config.printerName;
if (process.env.PRINT_SERVER_API_KEY) {
  config.apiKey = process.env.PRINT_SERVER_API_KEY;
}

// Initialize Express app
const app = express();

// Expand %TEMP% environment variable in tempDirectory path
const tempDir = config.tempDirectory.replace(/%TEMP%/g, process.env.TEMP || process.env.TMP || path.join(__dirname, 'temp'));
const logsDir = path.resolve(__dirname, config.logDirectory);

// Create directories if they don't exist
[logsDir, tempDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Configure Winston logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.printf(({ timestamp, level, message }) => {
      return `[${timestamp}] ${level.toUpperCase()}: ${message}`;
    })
  ),
  transports: [
    new winston.transports.File({
      filename: path.join(logsDir, 'print-history.log'),
      maxsize: 10485760, // 10MB
      maxFiles: 30
    }),
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message }) => {
          return `[${timestamp}] ${level}: ${message}`;
        })
      )
    })
  ]
});

// Middleware
app.use(express.json());

// CORS configuration
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);

    if (config.allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      logger.warn(`CORS blocked request from origin: ${origin}`);
      callback(new Error(`Not allowed by CORS. Origin ${origin} is not in allowedOrigins.`));
    }
  },
  credentials: true
};
app.use(cors(corsOptions));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMax,
  message: { success: false, message: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/', limiter);

// API Key validation middleware (optional)
const validateApiKey = (req, res, next) => {
  // If no API key is configured, skip validation
  if (!config.apiKey) {
    return next();
  }

  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  if (!apiKey || apiKey !== config.apiKey) {
    logger.warn(`Unauthorized API access attempt from ${req.ip}`);
    return res.status(401).json({
      success: false,
      message: 'Invalid or missing API key'
    });
  }

  next();
};

// Helper function to find BarTender executable
function findBarTenderExecutable() {
  const possiblePaths = [
    config.bartenderPath,
    'C:\\Program Files\\Seagull\\BarTender 11.4\\bartend.exe',
    'C:\\Program Files (x86)\\Seagull\\BarTender 11.4\\bartend.exe',
    'C:\\Program Files\\Seagull\\BarTender\\bartend.exe',
    'C:\\Program Files (x86)\\Seagull\\BarTender\\bartend.exe'
  ];

  for (const execPath of possiblePaths) {
    if (fs.existsSync(execPath)) {
      return execPath;
    }
  }

  return null;
}

// Helper function to generate job ID
function generateJobId() {
  return `JOB-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// Helper function to create CSV file with label data
async function createLabelCSV(labelData, csvPath) {
  const csvWriter = createCsvWriter({
    path: csvPath,
    header: [
      { id: 'itemName', title: 'Sheet1.Item Name' },
      { id: 'itemCode', title: 'Sheet1.Item Code' },
      { id: 'packagingType', title: 'Sheet1.Packaging Type' },
      { id: 'netWeight', title: 'Sheet1.Net Weight Pounds' },
      { id: 'company', title: 'Sheet2.Company' },
      { id: 'address1', title: 'Sheet2.Address 1' },
      { id: 'address2', title: 'Sheet2.Address 2' },
      { id: 'cityStateZip', title: 'Sheet2.City, State' },
      { id: 'zip', title: 'Sheet2.Zip Code' },
      { id: 'contactName', title: 'Sheet2.Contact Name' },
      { id: 'contactNumber', title: 'Sheet2.Contact Number' },
      { id: 'workOrderNumber', title: 'P.O.#' },
      { id: 'lotNumber', title: 'Lot Number' },
      { id: 'itemCount', title: 'Item Count' }
    ]
  });

  // Format: "City, State Zip"
  const cityStateZip = [
    labelData.shippingAddress?.city,
    labelData.shippingAddress?.state,
    labelData.shippingAddress?.zip
  ].filter(Boolean).join(', ');

  const record = {
    itemName: labelData.itemName || '',
    itemCode: labelData.itemCode || '',
    packagingType: labelData.packagingType || '',
    netWeight: labelData.netWeight || '',
    company: labelData.shippingAddress?.company || '',
    address1: labelData.shippingAddress?.address1 || '',
    address2: labelData.shippingAddress?.address2 || '',
    cityStateZip: cityStateZip,
    zip: labelData.shippingAddress?.zip || '',
    contactName: labelData.contactName || '',
    contactNumber: labelData.contactNumber || '',
    workOrderNumber: labelData.workOrderNumber || '',
    lotNumber: labelData.lotNumber || '',
    itemCount: labelData.itemCount || ''
  };

  await csvWriter.writeRecords([record]);
  logger.info(`CSV file created: ${csvPath}`);
}

// Helper function to execute BarTender print command
async function executePrintCommand(templatePath, csvPath, printerName, barTenderExe) {
  // Build command line arguments
  const args = [
    `/AF="${templatePath}"`,
    `/D="${csvPath}"`,
    '/P',
    printerName ? `/PRN="${printerName}"` : '',
    '/C=1',
    '/X'
  ].filter(Boolean).join(' ');

  const command = `"${barTenderExe}" ${args}`;

  logger.info(`Executing command: ${command}`);

  try {
    const { stdout, stderr } = await execAsync(command, {
      timeout: 30000,
      windowsHide: true
    });

    return {
      stdout: stdout || '',
      stderr: stderr || '',
      success: true
    };
  } catch (error) {
    return {
      stdout: error.stdout || '',
      stderr: error.stderr || error.message,
      success: false,
      error: error.message
    };
  }
}

// Validate label data
function validateLabelData(data) {
  const errors = [];

  if (!data.workOrderNumber) errors.push('workOrderNumber is required');
  if (!data.itemName) errors.push('itemName is required');
  if (!data.itemCode) errors.push('itemCode is required');
  if (!data.lotNumber) errors.push('lotNumber is required');

  if (!data.shippingAddress) {
    errors.push('shippingAddress is required');
  } else {
    if (!data.shippingAddress.company) errors.push('shippingAddress.company is required');
    if (!data.shippingAddress.address1) errors.push('shippingAddress.address1 is required');
    if (!data.shippingAddress.city) errors.push('shippingAddress.city is required');
    if (!data.shippingAddress.state) errors.push('shippingAddress.state is required');
    if (!data.shippingAddress.zip) errors.push('shippingAddress.zip is required');
  }

  return errors;
}

// Routes

// Health check endpoint
app.get('/api/health', (req, res) => {
  const barTenderExe = findBarTenderExecutable();
  const templateExists = fs.existsSync(config.templatePath);

  const status = {
    success: true,
    status: 'running',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    bartenderAvailable: barTenderExe !== null,
    checks: {
      barTenderExecutable: {
        found: barTenderExe !== null,
        path: barTenderExe || 'Not found'
      },
      template: {
        found: templateExists,
        path: config.templatePath
      },
      printer: {
        configured: config.printerName
      },
      tempDirectory: {
        path: tempDir,
        exists: fs.existsSync(tempDir)
      },
      logsDirectory: {
        path: logsDir,
        exists: fs.existsSync(logsDir)
      }
    }
  };

  const allChecksPass = status.checks.barTenderExecutable.found && status.checks.template.found;

  res.status(allChecksPass ? 200 : 503).json(status);
});

// Print label endpoint
app.post('/api/print-label', validateApiKey, async (req, res) => {
  const jobId = generateJobId();
  const labelData = req.body;

  logger.info(`${jobId} | New print request received for WO: ${labelData.workOrderNumber || 'N/A'}`);

  // Validate label data
  const validationErrors = validateLabelData(labelData);
  if (validationErrors.length > 0) {
    logger.error(`${jobId} | Validation failed: ${validationErrors.join(', ')}`);
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: validationErrors,
      jobId
    });
  }

  // Find BarTender executable
  const barTenderExe = findBarTenderExecutable();
  if (!barTenderExe) {
    logger.error(`${jobId} | BarTender executable not found`);
    return res.status(500).json({
      success: false,
      message: 'BarTender executable not found. Please check configuration.',
      jobId
    });
  }

  // Check if template exists
  if (!fs.existsSync(config.templatePath)) {
    logger.error(`${jobId} | Template file not found: ${config.templatePath}`);
    return res.status(500).json({
      success: false,
      message: `Template file not found: ${config.templatePath}`,
      jobId
    });
  }

  // Create temporary CSV file
  const csvFileName = `label-${jobId}.csv`;
  const csvPath = path.join(tempDir, csvFileName);

  try {
    // Create CSV with label data
    await createLabelCSV(labelData, csvPath);

    // Execute print command
    const result = await executePrintCommand(
      config.templatePath,
      csvPath,
      config.printerName,
      barTenderExe
    );

    if (result.success) {
      logger.info(`${jobId} | ${labelData.workOrderNumber} | SUCCESS | Label printed successfully`);

      // Clean up temp file after delay
      setTimeout(() => {
        try {
          if (fs.existsSync(csvPath)) {
            fs.unlinkSync(csvPath);
            logger.info(`${jobId} | Temporary file cleaned up: ${csvFileName}`);
          }
        } catch (cleanupError) {
          logger.warn(`${jobId} | Failed to cleanup temp file: ${cleanupError.message}`);
        }
      }, 5000);

      res.json({
        success: true,
        message: 'Label printed successfully',
        jobId,
        workOrderNumber: labelData.workOrderNumber,
        bartenderOutput: result.stdout || result.stderr || 'Print job completed'
      });
    } else {
      throw new Error(result.error || 'BarTender execution failed');
    }

  } catch (error) {
    logger.error(`${jobId} | ${labelData.workOrderNumber} | ERROR | ${error.message}`);

    // Clean up temp file on error
    try {
      if (fs.existsSync(csvPath)) {
        fs.unlinkSync(csvPath);
      }
    } catch (cleanupError) {
      logger.warn(`${jobId} | Failed to cleanup temp file after error: ${cleanupError.message}`);
    }

    res.status(500).json({
      success: false,
      message: 'Print job failed',
      error: error.message,
      jobId,
      bartenderOutput: error.stderr || ''
    });
  }
});

// Test print endpoint with sample data
app.get('/api/test-print', validateApiKey, async (req, res) => {
  const sampleData = {
    workOrderNumber: 'WO-TEST-001',
    itemCount: '1 of 1',
    itemName: 'Test Product Sample',
    itemCode: 'TEST-SKU-12345',
    packagingType: '55gal Drum',
    netWeight: '460 lbs',
    lotNumber: 'LCP0000000',
    shippingAddress: {
      company: 'Test Company Inc.',
      address1: '123 Test Street',
      address2: 'Suite 100',
      city: 'Test City',
      state: 'GA',
      zip: '30301'
    },
    contactName: 'John Doe',
    contactNumber: '555-123-4567',
    isFlammable: true
  };

  logger.info('Test print request received');

  // Create a mock request object with sample data
  req.body = sampleData;

  // Forward to print-label handler
  const jobId = generateJobId();
  const labelData = sampleData;

  logger.info(`${jobId} | Test print request`);

  // Find BarTender executable
  const barTenderExe = findBarTenderExecutable();
  if (!barTenderExe) {
    return res.status(500).json({
      success: false,
      message: 'BarTender executable not found',
      jobId
    });
  }

  // Check template
  if (!fs.existsSync(config.templatePath)) {
    return res.status(500).json({
      success: false,
      message: 'Template file not found',
      jobId
    });
  }

  // Create temp CSV
  const csvFileName = `label-test-${jobId}.csv`;
  const csvPath = path.join(tempDir, csvFileName);

  try {
    await createLabelCSV(labelData, csvPath);
    const result = await executePrintCommand(
      config.templatePath,
      csvPath,
      config.printerName,
      barTenderExe
    );

    // Cleanup
    setTimeout(() => {
      try {
        if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
      } catch (e) {}
    }, 5000);

    if (result.success) {
      logger.info(`${jobId} | Test print | SUCCESS`);
      res.json({
        success: true,
        message: 'Test label printed successfully',
        jobId,
        sampleData,
        bartenderOutput: result.stdout || result.stderr || 'Print completed'
      });
    } else {
      throw new Error(result.error);
    }
  } catch (error) {
    logger.error(`${jobId} | Test print | ERROR | ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Test print failed',
      error: error.message,
      jobId
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  logger.error(`Error: ${err.message}`);
  res.status(500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint not found'
  });
});

// Start server
const server = app.listen(config.port, () => {
  logger.info('='.repeat(70));
  logger.info('BarTender Print Server Started');
  logger.info('='.repeat(70));
  logger.info(`Server listening on port ${config.port}`);
  logger.info(`BarTender executable: ${findBarTenderExecutable() || 'NOT FOUND'}`);
  logger.info(`Template path: ${config.templatePath}`);
  logger.info(`Printer: ${config.printerName}`);
  logger.info(`API key required: ${config.apiKey ? 'Yes' : 'No (optional)'}`);
  logger.info(`Allowed origins: ${config.allowedOrigins.join(', ')}`);
  logger.info(`Temp directory: ${tempDir}`);
  logger.info(`Logs directory: ${logsDir}`);
  logger.info('='.repeat(70));
  logger.info('Available endpoints:');
  logger.info(`  GET  http://localhost:${config.port}/api/health`);
  logger.info(`  POST http://localhost:${config.port}/api/print-label`);
  logger.info(`  GET  http://localhost:${config.port}/api/test-print`);
  logger.info('='.repeat(70));
});

// Graceful shutdown
process.on('SIGINT', () => {
  logger.info('Shutting down gracefully...');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  logger.info('Shutting down gracefully...');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

module.exports = app;
