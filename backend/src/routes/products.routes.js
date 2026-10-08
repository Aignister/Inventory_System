const router = require('express').Router();
const c      = require('../controllers/products.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/categories',              c.getCategories);
router.post('/categories',             requireRole('ADMIN', 'MANAGER'), c.createCategory);
router.put('/categories/:id',          requireRole('ADMIN', 'MANAGER'), c.updateCategory);
router.patch('/categories/:id/status', requireRole('ADMIN', 'MANAGER'), c.setCategoryStatus);
router.delete('/categories/:id',       requireRole('ADMIN'), c.deleteCategory);

router.get('/',                        c.getProducts);
router.post('/',                       requireRole('ADMIN', 'MANAGER'), c.createProduct);

router.get('/:id',                     c.getProduct);
router.put('/:id',                     requireRole('ADMIN', 'MANAGER'), c.updateProduct);
router.patch('/:id/status',            requireRole('ADMIN'), c.setProductStatus);

router.get('/:id/stock',               c.getProductStock);
router.get('/:id/movements',           c.getProductMovements);
router.get('/:id/history',             c.getProductHistory);

module.exports = router;