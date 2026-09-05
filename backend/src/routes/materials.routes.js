const router = require('express').Router();
const c      = require('../controllers/materials.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/',              c.getMaterials);
router.post('/',             requireRole('ADMIN', 'MANAGER'), c.createMaterial);
router.get('/:id',           c.getMaterial);
router.put('/:id',           requireRole('ADMIN', 'MANAGER'), c.updateMaterial);
router.delete('/:id',        requireRole('ADMIN'), c.deleteMaterial);

router.post('/bom',          requireRole('ADMIN', 'MANAGER'), c.addBOMItem);
router.delete('/bom/:bom_id',requireRole('ADMIN', 'MANAGER'), c.removeBOMItem);

router.get('/suppliers',     c.getSuppliers);
router.post('/suppliers',    requireRole('ADMIN', 'MANAGER'), c.createSupplier);

module.exports = router;