const router = require('express').Router();
const c      = require('../controllers/users.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.use(requireRole('ADMIN'));

router.get('/roles',               c.getRoles);
router.get('/',                    c.getUsers);
router.post('/',                   c.createUser);
router.get('/:id',                 c.getUser);
router.put('/:id',                 c.updateUser);
router.patch('/:id/status',        c.setUserStatus);
router.post('/:id/reset-password', c.resetPassword);
router.get('/:id/history',         c.getUserHistory);

module.exports = router;
