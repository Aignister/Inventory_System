const router = require('express').Router();
const { login, logout, me, changePassword } = require('../controllers/auth.controller');
const { verifyToken }  = require('../middleware/auth.middleware');
const { loginLimiter } = require('../middleware/loginLimiter');

router.post('/login', loginLimiter, login);

router.post('/logout', verifyToken, logout);

router.get('/me', verifyToken, me);

router.post('/change-password', verifyToken, changePassword);

module.exports = router;
