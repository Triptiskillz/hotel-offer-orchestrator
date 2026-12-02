import { Router } from 'express';
import { getSupplierHotelsHandler, setSupplierStatus } from '../controllers/supplier.controller';

const router = Router();

router.get('/supplierA/hotels', getSupplierHotelsHandler('A'));
router.get('/supplierB/hotels', getSupplierHotelsHandler('B'));
router.post('/admin/suppliers/:id', setSupplierStatus);

export default router;
