const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
        user: 'alejandrocantillanes@gmail.com',
        pass: 'eyivqvohfskptpus'
    },
    tls: {
        rejectUnauthorized: false
    }
});

transporter.verify((error) => {
    if (error) {
        console.error('❌ Error en el servidor SMTP de Gmail:', error.message);
    } else {
        console.log('📧 Servidor Nodemailer (Gmail) listo para enviar correos.');
    }
});

module.exports = transporter;