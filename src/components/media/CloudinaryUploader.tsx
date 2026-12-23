import { useState } from 'react';
import { Upload, Trash2, Star, Loader2 } from 'lucide-react';
import { adminApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/format';
import type { ProductImageInput } from '../../types/admin';

export type CompressImageFn = (
  file: File,
  maxBytes?: number,
  maxWidth?: number,
) => Promise<File>;

interface Props {
  images: ProductImageInput[];
  onChange: (images: ProductImageInput[]) => void;
  folder?: string;
  maxFileBytes?: number;
  compressFile?: CompressImageFn;
}

const DEFAULT_MAX_FILE_BYTES = 1_500_000; // ~1.5 Mo
const DEFAULT_MAX_WIDTH = 1800;

async function defaultCompressToWebp(
  file: File,
  maxBytes = DEFAULT_MAX_FILE_BYTES,
  maxWidth = DEFAULT_MAX_WIDTH,
): Promise<File> {
  if (file.size <= maxBytes || typeof document === 'undefined') {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    let quality = 0.82;
    let bestBlob: Blob | null = null;

    while (quality >= 0.45) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', quality),
      );
      if (!blob) break;
      bestBlob = blob;
      if (blob.size <= maxBytes) break;
      quality -= 0.1;
    }

    if (!bestBlob || bestBlob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([bestBlob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export function CloudinaryUploader({
  images,
  onChange,
  folder = 'products',
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  compressFile,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    setStatusNote(null);

    try {
      const uploaded: ProductImageInput[] = [];
      let compressedCount = 0;

      for (const [idx, file] of files.entries()) {
        let fileToUpload = file;
        if (file.size > maxFileBytes) {
          const compressor = compressFile ?? defaultCompressToWebp;
          fileToUpload = await compressor(file, maxFileBytes, DEFAULT_MAX_WIDTH);
          if (fileToUpload.size < file.size) {
            compressedCount += 1;
          }
        }

        const { data } = await adminApi.uploadImage(fileToUpload, folder);
        uploaded.push({
          url: data.url,
          publicId: data.publicId,
          altText: file.name.replace(/\.[^.]+$/, ''),
          colorFilter: null,
          sortOrder: images.length + idx,
          isPrimary: images.length === 0 && idx === 0,
        });
      }

      onChange([...images, ...uploaded]);
      if (compressedCount > 0) {
        setStatusNote(
          `${compressedCount} image${compressedCount > 1 ? 's' : ''} compressée${compressedCount > 1 ? 's' : ''} automatiquement avant envoi.`,
        );
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Échec de l'envoi vers Cloudinary."));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleRemove(index: number) {
    const target = images[index];
    setError(null);
    setStatusNote(null);
    try {
      if (target?.publicId) {
        await adminApi.deleteImage(target.publicId);
      }
      const next = images
        .filter((_, i) => i !== index)
        .map((img, i) => ({
          ...img,
          sortOrder: i,
          isPrimary: i === 0 ? true : img.isPrimary,
        }));
      if (next.length > 0 && !next.some((img) => img.isPrimary)) {
        next[0].isPrimary = true;
      }
      onChange(next);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Impossible de supprimer cette image.'));
    }
  }

  function handleSetPrimary(index: number) {
    onChange(
      images.map((img, i) => ({
        ...img,
        isPrimary: i === index,
        sortOrder: i,
      })),
    );
  }

  return (
    <div className="space-y-3">
      <label className="flex flex-col items-center justify-center border-2 border-dashed border-orange-200 bg-orange-50/40 hover:bg-orange-50 rounded-2xl p-6 cursor-pointer transition">
        {uploading ? (
          <Loader2 className="w-7 h-7 text-orange-600 animate-spin mb-2" />
        ) : (
          <Upload className="w-7 h-7 text-orange-600 mb-2" />
        )}
        <span className="text-sm font-semibold text-gray-800">
          {uploading
            ? 'Compression & upload vers Cloudinary...'
            : 'Ajouter des photos (T-shirts, Casquettes, Chaussettes)'}
        </span>
        <span className="text-xs text-gray-500 mt-1">
          JPG, PNG, WEBP, AVIF — compression auto &gt;{' '}
          {Math.round(maxFileBytes / 100_000) / 10} Mo
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          onChange={handleFilesSelected}
          disabled={uploading}
          className="hidden"
        />
      </label>

      {statusNote && (
        <p className="text-xs font-medium text-emerald-700">{statusNote}</p>
      )}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {images.map((img, idx) => (
            <div
              key={img.publicId ?? `${img.url}-${idx}`}
              className="relative group rounded-xl overflow-hidden border border-gray-200 bg-white aspect-square"
            >
              <img
                src={img.url}
                alt={img.altText || 'Produit'}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-1.5 bg-black/60 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => handleSetPrimary(idx)}
                  className={`p-1 rounded ${
                    img.isPrimary
                      ? 'bg-orange-600 text-white'
                      : 'bg-white/90 text-gray-700'
                  }`}
                  title="Image principale"
                >
                  <Star className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  className="p-1 rounded bg-red-600 text-white"
                  title="Supprimer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}