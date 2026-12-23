import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type {
  CategoryDTO,
  DeliveryRateDTO,
  ProductDTO,
  ProductVariantDTO,
  UploadResponse,
} from '../types/admin';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:4000/api/v1';

export const ADMIN_TOKEN_KEY = 'djorgbaye_admin_token';

export type AdminOrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'PREPARING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'EXCHANGE_REQUESTED'
  | 'EXCHANGED';

export type AdminPaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REFUNDED';

export interface UpdateOrderStatusPayload {
  status: AdminOrderStatus | string;
  paymentStatus?: AdminPaymentStatus | string;
  restockItems?: boolean;
  notifyCustomer?: boolean;
  exchangeNote?: string | null;
}

export interface UpdateOrderStatusResponse {
  order?: unknown;
  stockRestocked?: boolean;
  notificationSent?: boolean;
}

export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  try {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // storage indisponible
  }
}

export function clearAdminToken(): void {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // storage indisponible
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = getAdminToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const status = error.response?.status;
    const reqConfig = error.config as InternalAxiosRequestConfig | undefined;
    const url = reqConfig?.url ?? '';
    if (status === 401 && !url.includes('/auth/login')) {
      clearAdminToken();
    }
    return Promise.reject(error);
  },
);

export interface UploadProductImagesPayload {
  primary?: File | null;
  secondary?: File[];
  folder?: string;
}

export const adminApi = {
  // Auth
  login: (payload: { email: string; password: string }) =>
    api.post<{
      token?: string;
      accessToken?: string;
      user: { id: string; email: string; role: string };
    }>('/auth/login', payload),

  // Médias Cloudinary
  uploadImage: (file: File, folder?: string) => {
    const formData = new FormData();
    formData.append('file', file);
    if (folder) formData.append('folder', folder);
    return api.post<UploadResponse>('/admin/uploads', formData);
  },
  uploadProductImages: ({
    primary,
    secondary = [],
    folder,
  }: UploadProductImagesPayload) => {
    const formData = new FormData();
    if (primary) formData.append('primary', primary);
    for (const file of secondary) {
      formData.append('secondary', file);
    }
    if (folder) formData.append('folder', folder);
    return api.post<UploadResponse>('/admin/uploads', formData);
  },
  deleteImage: (publicId: string) =>
    api.delete<{ message: string }>('/admin/uploads', { data: { publicId } }),

  // Catégories
  listCategories: () =>
    api.get<{ categories: CategoryDTO[] }>('/catalog/categories'),
  createCategory: (payload: Partial<CategoryDTO>) =>
    api.post<{ category: CategoryDTO }>('/admin/categories', payload),
  updateCategory: (categoryId: string, payload: Partial<CategoryDTO>) =>
    api.patch<{ category: CategoryDTO }>(
      `/admin/categories/${categoryId}`,
      payload,
    ),
  deleteCategory: (categoryId: string) =>
    api.delete<{ deleted?: boolean; message?: string }>(
      `/admin/categories/${categoryId}`,
    ),

  // Produits & variantes
  listProducts: () => api.get<{ products: ProductDTO[] }>('/admin/products'),
  createProduct: (payload: Partial<ProductDTO>) =>
    api.post<{ product: ProductDTO }>('/admin/products', payload),
  updateProduct: (productId: string, payload: Partial<ProductDTO>) =>
    api.patch<{ product: ProductDTO }>(`/admin/products/${productId}`, payload),
  deleteProduct: (productId: string) =>
    api.delete<{ deleted?: boolean; productId?: string; message?: string }>(
      `/admin/products/${productId}`,
    ),
  createVariant: (productId: string, payload: ProductVariantDTO) =>
    api.post<{ variant: ProductVariantDTO }>(
      `/admin/products/${productId}/variants`,
      payload,
    ),
  updateVariant: (variantId: string, payload: Partial<ProductVariantDTO>) =>
    api.patch<{ variant: ProductVariantDTO }>(
      `/admin/variants/${variantId}`,
      payload,
    ),

  // Commandes
  listOrders: () => api.get<{ orders: unknown[] }>('/admin/orders'),
  updateOrderStatus: (orderId: string, payload: UpdateOrderStatusPayload) =>
    api.patch<UpdateOrderStatusResponse>(`/admin/orders/${orderId}`, payload),

  // Livraison (mode gratuit : conservez uniquement si l'écran admin en a encore besoin)
  listDeliveryRates: () =>
    api.get<{ rates: DeliveryRateDTO[] }>('/admin/delivery-rates'),
  upsertDeliveryRate: (payload: DeliveryRateDTO) =>
    api.put<{ rate: DeliveryRateDTO }>('/admin/delivery-rates', {
      ...payload,
      feeXof: 0,
    }),
};
