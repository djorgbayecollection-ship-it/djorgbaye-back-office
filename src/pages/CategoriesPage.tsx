import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  FolderTree,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { adminApi, api } from '../services/api';
import { getApiErrorMessage, slugify } from '../lib/format';
import type { CategoryDTO } from '../types/admin';

interface CategoryEditDraft {
  nameFr: string;
  nameEn: string;
  nameAr: string;
  slug: string;
  sortOrder: string;
  isActive: boolean;
}

export function CategoriesPage() {
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Formulaire de création
  const [nameFr, setNameFr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [sortOrder, setSortOrder] = useState('1');
  const [creating, setCreating] = useState(false);

  // Filtres
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'active' | 'blocked'>('all');

  // Édition inline
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<CategoryEditDraft | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadCategories() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await adminApi.listCategories();
      const list = [...(data.categories ?? [])].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      );
      setCategories(list);
      setSortOrder(String(list.length + 1));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Impossible de charger les catégories.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCategories();
  }, []);

  const kpis = useMemo(() => {
    const total = categories.length;
    const active = categories.filter((c) => c.isActive).length;
    const blocked = total - active;
    return { total, active, blocked };
  }, [categories]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((cat) => {
      if (visibilityFilter === 'active' && !cat.isActive) return false;
      if (visibilityFilter === 'blocked' && cat.isActive) return false;
      if (!q) return true;
      return (
        cat.nameFr.toLowerCase().includes(q) ||
        (cat.nameEn ?? '').toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q)
      );
    });
  }, [categories, search, visibilityFilter]);

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedFr = nameFr.trim();
    if (!trimmedFr) {
      setError('Le nom français de la catégorie est obligatoire.');
      return;
    }

    setCreating(true);
    setError(null);
    setFeedback(null);

    try {
      const finalSlug = (slug.trim() || slugify(trimmedFr)).trim();
      const { data } = await adminApi.createCategory({
        slug: finalSlug,
        nameFr: trimmedFr,
        nameEn: nameEn.trim() || trimmedFr,
        nameAr: nameAr.trim() || null,
        sortOrder: Math.max(0, Math.round(Number(sortOrder) || categories.length + 1)),
        isActive: true,
      });

      const created = data.category;
      setCategories((prev) =>
        [...prev, created].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      );
      setNameFr('');
      setNameEn('');
      setNameAr('');
      setSlug('');
      setSlugEdited(false);
      setSortOrder(String(categories.length + 2));
      setFeedback(`Catégorie « ${created.nameFr} » créée.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Création de catégorie impossible.'));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(cat: CategoryDTO) {
    setEditingId(cat.id);
    setEditDraft({
      nameFr: cat.nameFr,
      nameEn: cat.nameEn ?? cat.nameFr,
      nameAr: cat.nameAr ?? '',
      slug: cat.slug,
      sortOrder: String(cat.sortOrder ?? 0),
      isActive: Boolean(cat.isActive),
    });
    setError(null);
    setFeedback(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft(null);
  }

  async function handleSaveEdit(categoryId: string) {
    if (!editDraft) return;
    const trimmedFr = editDraft.nameFr.trim();
    if (!trimmedFr) {
      setError('Le nom FR est requis.');
      return;
    }

    setBusyId(categoryId);
    setError(null);
    setFeedback(null);

    try {
      const payload: Partial<CategoryDTO> = {
        nameFr: trimmedFr,
        nameEn: editDraft.nameEn.trim() || trimmedFr,
        nameAr: editDraft.nameAr.trim() || null,
        slug: (editDraft.slug.trim() || slugify(trimmedFr)).trim(),
        sortOrder: Math.max(0, Math.round(Number(editDraft.sortOrder) || 0)),
        isActive: editDraft.isActive,
      };

      const { data } = await adminApi.updateCategory(categoryId, payload);
      const updated = data.category ?? ({ ...payload, id: categoryId } as CategoryDTO);

      setCategories((prev) =>
        prev
          .map((item) => (item.id === categoryId ? { ...item, ...updated } : item))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      );
      setEditingId(null);
      setEditDraft(null);
      setFeedback(`Catégorie « ${trimmedFr} » mise à jour.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Modification impossible.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleBlock(cat: CategoryDTO) {
    setBusyId(cat.id);
    setError(null);
    setFeedback(null);

    const nextActive = !cat.isActive;
    try {
      const { data } = await adminApi.updateCategory(cat.id, {
        isActive: nextActive,
      });
      const updated = data.category ?? { ...cat, isActive: nextActive };
      setCategories((prev) =>
        prev.map((item) => (item.id === cat.id ? { ...item, ...updated } : item))
      );
      setFeedback(
        nextActive
          ? `Catégorie « ${cat.nameFr} » débloquée (visible en boutique).`
          : `Catégorie « ${cat.nameFr} » bloquée (masquée de la boutique).`
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Changement de blocage impossible.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteCategory(cat: CategoryDTO) {
    const confirmed = window.confirm(
      `Supprimer définitivement « ${cat.nameFr} » ?\nSi la catégorie est liée à des produits ou si DELETE n'est pas exposé, elle sera bloquée (masquée).`
    );
    if (!confirmed) return;

    setBusyId(cat.id);
    setError(null);
    setFeedback(null);

    try {
      await api.delete(`/admin/categories/${cat.id}`);
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
      if (editingId === cat.id) cancelEdit();
      setFeedback(`Catégorie « ${cat.nameFr} » supprimée.`);
    } catch (err: unknown) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'response' in err &&
        typeof (err as { response?: { status?: number } }).response?.status === 'number'
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;

      if (status === 404 || status === 405 || status === 409) {
        try {
          await adminApi.updateCategory(cat.id, { isActive: false });
          setCategories((prev) =>
            prev.map((item) =>
              item.id === cat.id ? { ...item, isActive: false } : item
            )
          );
          setFeedback(
            `Suppression directe indisponible : « ${cat.nameFr} » a été bloquée et masquée.`
          );
          return;
        } catch (fallbackErr) {
          setError(getApiErrorMessage(fallbackErr, 'Blocage de secours impossible.'));
          return;
        }
      }

      setError(getApiErrorMessage(err, 'Suppression de catégorie impossible.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            DJOR-GBAYE • Catalogue multilingue
          </p>
          <h2 className="text-2xl font-black text-gray-900">Catégories</h2>
          <p className="text-sm text-gray-500">
            Créez, modifiez, bloquez (masquez) ou supprimez les catégories de la boutique.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadCategories()}
          disabled={loading}
          className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-orange-50 transition inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-3 gap-3.5">
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Total</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.total}</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Visibles</p>
          <p className="text-xl font-black text-emerald-700 mt-1">{kpis.active}</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Bloquées</p>
          <p className="text-xl font-black text-amber-600 mt-1">{kpis.blocked}</p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Création */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="bg-white border border-orange-100 rounded-3xl p-5 sm:p-6 shadow-sm space-y-3"
      >
        <div className="flex items-center gap-2 text-gray-900">
          <FolderTree className="w-4 h-4 text-orange-600" />
          <h3 className="text-sm font-black uppercase tracking-wider">
            Nouvelle catégorie
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={nameFr}
            onChange={(e) => {
              const val = e.target.value;
              setNameFr(val);
              if (!slugEdited) setSlug(slugify(val));
            }}
            placeholder="Nom FR (ex: Ensembles)"
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
          />
          <input
            type="text"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="Nom EN (ex: Sets)"
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
          />
          <input
            type="text"
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(slugify(e.target.value));
            }}
            placeholder="slug-url"
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono"
          />
          <input
            type="number"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            placeholder="Ordre"
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
          />
          <button
            type="submit"
            disabled={creating}
            className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Ajout…' : 'Ajouter'}
          </button>
        </div>
      </form>

      {/* Filtres & liste */}
      <div className="bg-white border border-orange-100 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une catégorie ou un slug…"
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm"
            />
          </div>

          <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
            {(['all', 'active', 'blocked'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setVisibilityFilter(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  visibilityFilter === mode
                    ? 'bg-orange-600 text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {mode === 'all' ? 'Toutes' : mode === 'active' ? 'Visibles' : 'Bloquées'}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-gray-500 text-center py-8">Chargement…</p>
        ) : filteredCategories.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-8">
            Aucune catégorie trouvée.
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredCategories.map((cat) => {
              const isEditing = editingId === cat.id && editDraft !== null;
              const isBusy = busyId === cat.id;

              return (
                <div
                  key={cat.id}
                  className={`py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                    !cat.isActive ? 'opacity-75' : ''
                  }`}
                >
                  {isEditing ? (
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      <input
                        type="text"
                        value={editDraft.nameFr}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, nameFr: e.target.value })
                        }
                        placeholder="Nom FR"
                        className="px-3 py-2 rounded-xl border border-orange-200 bg-white text-sm font-semibold"
                      />
                      <input
                        type="text"
                        value={editDraft.nameEn}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, nameEn: e.target.value })
                        }
                        placeholder="Nom EN"
                        className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                      />
                      <input
                        type="text"
                        value={editDraft.slug}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, slug: slugify(e.target.value) })
                        }
                        placeholder="slug"
                        className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={editDraft.sortOrder}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, sortOrder: e.target.value })
                        }
                        placeholder="Ordre"
                        className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                      />
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-700">
                        <input
                          type="checkbox"
                          checked={editDraft.isActive}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, isActive: e.target.checked })
                          }
                          className="accent-orange-600 rounded"
                        />
                        Visible boutique
                      </label>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-gray-900">{cat.nameFr}</p>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            cat.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {cat.isActive ? 'Visible' : 'Bloquée'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">
                        {cat.nameEn} • /{cat.slug} • Ordre #{cat.sortOrder ?? 0}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveEdit(cat.id)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Enregistrer
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={cancelEdit}
                          className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          Annuler
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => startEdit(cat)}
                          className="px-3 py-1.5 rounded-xl border border-orange-200 bg-orange-50/70 text-xs font-bold text-orange-700 hover:bg-orange-100 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Modifier
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleBlock(cat)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 ${
                            cat.isActive
                              ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {cat.isActive ? 'Bloquer' : 'Débloquer'}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteCategory(cat)}
                          className="px-3 py-1.5 rounded-xl border border-red-200 bg-red-50/70 text-xs font-bold text-red-700 hover:bg-red-100 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Supprimer
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}