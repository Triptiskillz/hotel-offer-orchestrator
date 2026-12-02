import { Router } from 'express';
import hotelRoutes from './hotel.routes';
import supplierRoutes from './supplier.routes';
import healthRoutes from './health.routes';

const router = Router();

router.use('/api/hotels', hotelRoutes);
router.use('/health', healthRoutes);
router.use('/', supplierRoutes); // /supplierA/hotels, /supplierB/hotels, /admin/suppliers/:id

export default router;
