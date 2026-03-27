const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

/**
 * Generates a PDF certificate for a completed course.
 * @param {object} opts
 * @param {string} opts.studentName
 * @param {string} opts.courseName
 * @param {string} opts.teacherName
 * @param {string} opts.institution
 * @param {Date}   opts.completedAt
 * @param {string} opts.certId        — unique cert ID string
 * @param {string} opts.outputPath    — absolute path to write the PDF to
 * @returns {Promise<void>}
 */
function generateCertificate({ studentName, courseName, teacherName, institution, completedAt, certId, outputPath }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40 });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    const W = doc.page.width;
    const H = doc.page.height;

    // --- Background gradient simulation via filled rects ---
    doc.rect(0, 0, W, H).fill('#0f172a');          // dark navy background
    doc.rect(0, 0, W, 8).fill('#6366f1');           // top accent bar
    doc.rect(0, H - 8, W, 8).fill('#6366f1');       // bottom accent bar

    // Border frame
    doc.rect(20, 20, W - 40, H - 40)
      .lineWidth(2)
      .strokeColor('#6366f1')
      .stroke();

    // Inner frame
    doc.rect(28, 28, W - 56, H - 56)
      .lineWidth(0.5)
      .strokeColor('#4338ca')
      .stroke();

    // Institution
    doc.font('Helvetica-Bold')
      .fontSize(13)
      .fillColor('#a5b4fc')
      .text(institution || 'QGX Learning Portal', 0, 50, { align: 'center' });

    // Title
    doc.font('Helvetica-Bold')
      .fontSize(36)
      .fillColor('#ffffff')
      .text('Certificate of Completion', 0, 80, { align: 'center' });

    // Divider
    const midY = 135;
    doc.moveTo(80, midY).lineTo(W - 80, midY).lineWidth(1).strokeColor('#6366f1').stroke();

    // "This certifies that"
    doc.font('Helvetica')
      .fontSize(13)
      .fillColor('#94a3b8')
      .text('This certifies that', 0, 155, { align: 'center' });

    // Student name
    doc.font('Helvetica-Bold')
      .fontSize(30)
      .fillColor('#f0abfc')
      .text(studentName, 0, 175, { align: 'center' });

    // "has successfully completed"
    doc.font('Helvetica')
      .fontSize(13)
      .fillColor('#94a3b8')
      .text('has successfully completed the course', 0, 215, { align: 'center' });

    // Course name
    doc.font('Helvetica-Bold')
      .fontSize(22)
      .fillColor('#67e8f9')
      .text(courseName, 0, 237, { align: 'center' });

    // Divider 2
    doc.moveTo(80, 278).lineTo(W - 80, 278).lineWidth(0.5).strokeColor('#334155').stroke();

    // Date & Teacher row
    const dateStr = new Date(completedAt).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'long', year: 'numeric',
    });

    doc.font('Helvetica')
      .fontSize(11)
      .fillColor('#94a3b8')
      .text(`Issued by: ${teacherName}`, 80, 290, { align: 'left', width: (W - 160) / 2 });

    doc.text(`Date: ${dateStr}`, (W / 2) + 10, 290, { align: 'left', width: (W - 160) / 2 });

    // Cert ID footer
    doc.font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(`Certificate ID: ${certId}`, 0, H - 48, { align: 'center' });

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

module.exports = generateCertificate;
