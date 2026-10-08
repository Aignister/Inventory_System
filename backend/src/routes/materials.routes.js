const router = require('express').Router();
const c      = require('../controllers/materials.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/suppliers',                    c.getSuppliers);
router.post('/suppliers',                   requireRole('ADMIN', 'MANAGER'), c.createSupplier);
router.get('/suppliers/:id',                c.getSupplier);
router.put('/suppliers/:id',                requireRole('ADMIN', 'MANAGER'), c.updateSupplier);
router.patch('/suppliers/:id/status',       requireRole('ADMIN'), c.setSupplierStatus);

router.post('/bom',                         requireRole('ADMIN', 'MANAGER'), c.addBOMItem);
router.delete('/bom/:bom_id',               requireRole('ADMIN', 'MANAGER'), c.removeBOMItem);

// Materiales
router.get('/',                             c.getMaterials);
router.post('/',                            requireRole('ADMIN', 'MANAGER'), c.createMaterial);

router.get('/:id',                          c.getMaterial);
router.put('/:id',                          requireRole('ADMIN', 'MANAGER'), c.updateMaterial);
router.patch('/:id/status',                 requireRole('ADMIN'), c.setMaterialStatus);

router.get('/:id/stock',                    c.getMaterialStock);
router.get('/:id/movements',                c.getMaterialMovements);
router.get('/:id/usage',                    c.getMaterialUsage);
router.get('/:id/history',                  c.getMaterialHistory);

router.get('/:id/suppliers',                c.getMaterialSuppliers);
router.put('/:id/suppliers/:supplierId',    requireRole('ADMIN', 'MANAGER'), c.linkSupplier);
router.delete('/:id/suppliers/:supplierId', requireRole('ADMIN', 'MANAGER'), c.unlinkSupplier);

module.exports = router;
