import crypto from 'crypto';
import { PrismaClient } from '../generated/prisma';

type Row = Record<string, any>;

function uuid(): string {
  return crypto.randomUUID();
}

function matchesScalar(actual: any, cond: any): boolean {
  if (cond === undefined) return true;
  if (cond === null || typeof cond !== 'object' || cond instanceof Date) {
    return actual === cond;
  }
  if ('equals' in cond) {
    if (
      cond.mode === 'insensitive' &&
      typeof actual === 'string' &&
      typeof cond.equals === 'string'
    ) {
      return actual.toLowerCase() === cond.equals.toLowerCase();
    }
    return actual === cond.equals;
  }
  if ('contains' in cond) {
    if (typeof actual !== 'string') return false;
    if (cond.mode === 'insensitive') {
      return actual.toLowerCase().includes(String(cond.contains).toLowerCase());
    }
    return actual.includes(String(cond.contains));
  }
  if ('in' in cond && Array.isArray(cond.in)) {
    return cond.in.includes(actual);
  }
  if ('notIn' in cond && Array.isArray(cond.notIn)) {
    return !cond.notIn.includes(actual);
  }
  if ('not' in cond) {
    return actual !== cond.not;
  }
  return true;
}

export function createInMemoryPrismaClient(): PrismaClient {
  const db = {
    fakultas: [] as Row[],
    prodi: [] as Row[],
    users: [] as Row[],
    profiles: [] as Row[],
    kolabExternal: [] as Row[],
    kelompokBidang: [] as Row[],
    skimKegiatan: [] as Row[],
    jenisDokumen: [] as Row[],
    kategoriCapaian: [] as Row[],
    kategoriPublikasi: [] as Row[],
    kategoriHki: [] as Row[],
    penelitian: [] as Row[],
    anggotaPenelitian: [] as Row[],
    dokumenPenelitian: [] as Row[],
    publikasiKarya: [] as Row[],
    penulisPublikasi: [] as Row[],
    dokumenPublikasi: [] as Row[],
    hki: [] as Row[],
    penulisHki: [] as Row[],
    dokumenHki: [] as Row[],
    reviewLogs: [] as Row[],
  };

  let seqKelompok = 1;
  let seqSkim = 1;
  let seqJenisDok = 1;

  const enrichProdi = (prodiRow?: Row | null): Row | null => {
    if (!prodiRow) return null;
    return {
      ...prodiRow,
      fakultas: db.fakultas.find((f) => f.fakultas_id === prodiRow.fakultas_id) ?? null,
    };
  };

  const enrichProfile = (profRow?: Row | null): Row | null => {
    if (!profRow) return null;
    const pr = profRow.prodi_id
      ? db.prodi.find((p) => p.prodi_id === profRow.prodi_id) ?? null
      : null;
    return {
      ...profRow,
      prodi: enrichProdi(pr),
    };
  };

  const getRelations = (table: string, row: Row): Row => {
    if (!row) return row;
    switch (table) {
      case 'fakultas':
        return {
          ...row,
          prodi: db.prodi.filter((p) => p.fakultas_id === row.fakultas_id),
        };
      case 'prodi':
        return enrichProdi(row)!;
      case 'profiles':
        return {
          ...enrichProfile(row)!,
          user: db.users.find((u) => u.user_id === row.user_id) ?? null,
        };
      case 'users':
        return {
          ...row,
          profile: enrichProfile(db.profiles.find((p) => p.user_id === row.user_id) ?? null),
        };
      case 'penelitian':
        return {
          ...row,
          creator: getRelations('users', db.users.find((u) => u.user_id === row.user_id)!),
          verified_by: row.verified_by_id
            ? getRelations('users', db.users.find((u) => u.user_id === row.verified_by_id)!)
            : null,
          kelompok_bidang:
            db.kelompokBidang.find((k) => k.id === row.kelompok_bidang_id) ?? null,
          skim: db.skimKegiatan.find((s) => s.id === row.skim_id) ?? null,
          anggota: db.anggotaPenelitian
            .filter((a) => a.penelitian_id === row.penelitian_id)
            .map((a) => ({
              ...a,
              user: a.user_id
                ? getRelations('users', db.users.find((u) => u.user_id === a.user_id)!)
                : null,
              external: a.ext_id
                ? db.kolabExternal.find((e) => e.ext_id === a.ext_id) ?? null
                : null,
            })),
          dokumen: db.dokumenPenelitian
            .filter((d) => d.penelitian_id === row.penelitian_id)
            .map((d) => ({
              ...d,
              jenis_dokumen:
                db.jenisDokumen.find((j) => j.id === d.jenis_dokumen_id) ?? null,
            })),
          review_logs: db.reviewLogs
            .filter((r) => r.penelitian_id === row.penelitian_id)
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .map((r) => ({
              ...r,
              reviewer: getRelations(
                'users',
                db.users.find((u) => u.user_id === r.reviewer_id)!
              ),
            })),
        };
      case 'dokumenPenelitian': {
        const pen = db.penelitian.find((p) => p.penelitian_id === row.penelitian_id);
        return {
          ...row,
          jenis_dokumen: db.jenisDokumen.find((j) => j.id === row.jenis_dokumen_id) ?? null,
          penelitian: pen ? getRelations('penelitian', pen) : null,
        };
      }
      case 'publikasiKarya':
        return {
          ...row,
          creator: getRelations('users', db.users.find((u) => u.user_id === row.user_id)!),
          verified_by: row.verified_by_id
            ? getRelations('users', db.users.find((u) => u.user_id === row.verified_by_id)!)
            : null,
          kategori: db.kategoriPublikasi.find((k) => k.id === row.kategori_id) ?? null,
          kategori_capaian: row.kategori_capaian_id
            ? db.kategoriCapaian.find((c) => c.capaian_id === row.kategori_capaian_id) ?? null
            : null,
          penelitian: row.penelitian_id
            ? db.penelitian.find((p) => p.penelitian_id === row.penelitian_id) ?? null
            : null,
          penulis: db.penulisPublikasi
            .filter((p) => p.publikasi_id === row.publikasi_id)
            .sort((a, b) => a.urutan - b.urutan)
            .map((p) => ({
              ...p,
              user: p.user_id
                ? getRelations('users', db.users.find((u) => u.user_id === p.user_id)!)
                : null,
              external: p.ext_id
                ? db.kolabExternal.find((e) => e.ext_id === p.ext_id) ?? null
                : null,
            })),
          dokumen: db.dokumenPublikasi
            .filter((d) => d.publikasi_id === row.publikasi_id)
            .map((d) => ({
              ...d,
              jenis_dokumen:
                db.jenisDokumen.find((j) => j.id === d.jenis_dokumen_id) ?? null,
            })),
          review_logs: db.reviewLogs
            .filter((r) => r.publikasi_id === row.publikasi_id)
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .map((r) => ({
              ...r,
              reviewer: getRelations(
                'users',
                db.users.find((u) => u.user_id === r.reviewer_id)!
              ),
            })),
        };
      case 'dokumenPublikasi': {
        const pub = db.publikasiKarya.find((p) => p.publikasi_id === row.publikasi_id);
        return {
          ...row,
          jenis_dokumen: db.jenisDokumen.find((j) => j.id === row.jenis_dokumen_id) ?? null,
          publikasi: pub ? getRelations('publikasiKarya', pub) : null,
        };
      }
      case 'hki':
        return {
          ...row,
          creator: getRelations('users', db.users.find((u) => u.user_id === row.user_id)!),
          verified_by: row.verified_by_id
            ? getRelations('users', db.users.find((u) => u.user_id === row.verified_by_id)!)
            : null,
          kategori: db.kategoriHki.find((k) => k.id === row.kategori_id) ?? null,
          kategori_capaian: row.kategori_capaian_id
            ? db.kategoriCapaian.find((c) => c.capaian_id === row.kategori_capaian_id) ?? null
            : null,
          penelitian: row.penelitian_id
            ? db.penelitian.find((p) => p.penelitian_id === row.penelitian_id) ?? null
            : null,
          penulis: db.penulisHki
            .filter((p) => p.hki_id === row.hki_id)
            .sort((a, b) => a.urutan - b.urutan)
            .map((p) => ({
              ...p,
              user: p.user_id
                ? getRelations('users', db.users.find((u) => u.user_id === p.user_id)!)
                : null,
              external: p.ext_id
                ? db.kolabExternal.find((e) => e.ext_id === p.ext_id) ?? null
                : null,
            })),
          dokumen: db.dokumenHki
            .filter((d) => d.hki_id === row.hki_id)
            .map((d) => ({
              ...d,
              jenis_dokumen:
                db.jenisDokumen.find((j) => j.id === d.jenis_dokumen_id) ?? null,
            })),
          review_logs: db.reviewLogs
            .filter((r) => r.hki_id === row.hki_id)
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .map((r) => ({
              ...r,
              reviewer: getRelations(
                'users',
                db.users.find((u) => u.user_id === r.reviewer_id)!
              ),
            })),
        };
      case 'dokumenHki': {
        const hki = db.hki.find((h) => h.hki_id === row.hki_id);
        return {
          ...row,
          jenis_dokumen: db.jenisDokumen.find((j) => j.id === row.jenis_dokumen_id) ?? null,
          hki: hki ? getRelations('hki', hki) : null,
        };
      }
      case 'reviewLogs':
        return {
          ...row,
          reviewer: getRelations(
            'users',
            db.users.find((u) => u.user_id === row.reviewer_id)!
          ),
          penelitian: row.penelitian_id
            ? db.penelitian.find((p) => p.penelitian_id === row.penelitian_id) ?? null
            : null,
          publikasi: row.publikasi_id
            ? db.publikasiKarya.find((p) => p.publikasi_id === row.publikasi_id) ?? null
            : null,
          hki: row.hki_id ? db.hki.find((h) => h.hki_id === row.hki_id) ?? null : null,
        };
      default:
        return { ...row };
    }
  };

  const matchWhere = (table: string, rawRow: Row, where?: Row): boolean => {
    if (!where) return true;
    const row = table === 'nested' ? rawRow : getRelations(table, rawRow);

    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (key === 'OR' && Array.isArray(cond)) {
        if (!cond.some((sub) => matchWhere('nested', row, sub))) return false;
        continue;
      }
      if (key === 'AND' && Array.isArray(cond)) {
        if (!cond.every((sub) => matchWhere('nested', row, sub))) return false;
        continue;
      }
      if (
        cond !== null &&
        typeof cond === 'object' &&
        !(cond instanceof Date) &&
        'some' in cond &&
        Array.isArray(row[key])
      ) {
        const ok = (row[key] as Row[]).some((child) =>
          Object.entries(cond.some).every(([ck, cv]) => matchesScalar(child[ck], cv))
        );
        if (!ok) return false;
        continue;
      }
      if (
        cond !== null &&
        typeof cond === 'object' &&
        !(cond instanceof Date) &&
        !('equals' in cond) &&
        !('contains' in cond) &&
        !('in' in cond) &&
        !('notIn' in cond) &&
        !('not' in cond)
      ) {
        if (!row[key] || typeof row[key] !== 'object') return false;
        if (!matchWhere('nested', row[key], cond)) return false;
        continue;
      }

      if (!matchesScalar(row[key], cond)) return false;
    }
    return true;
  };

  function makeDelegate(
    tableKey: keyof typeof db,
    pkField: string,
    autoIdFn?: () => any
  ) {
    return {
      findMany: async (args: Row = {}) => {
        let list = db[tableKey]
          .filter((r) => matchWhere(tableKey, r, args.where))
          .map((r) => getRelations(tableKey, r));
        if (typeof args.skip === 'number') list = list.slice(args.skip);
        if (typeof args.take === 'number') list = list.slice(0, args.take);
        return list;
      },
      findFirst: async (args: Row = {}) => {
        const found = db[tableKey].find((r) => matchWhere(tableKey, r, args.where));
        return found ? getRelations(tableKey, found) : null;
      },
      findUnique: async (args: Row = {}) => {
        const found = db[tableKey].find((r) => matchWhere(tableKey, r, args.where));
        return found ? getRelations(tableKey, found) : null;
      },
      count: async (args: Row = {}) => {
        return db[tableKey].filter((r) => matchWhere(tableKey, r, args.where)).length;
      },
      create: async (args: Row) => {
        const now = new Date();
        const data = { ...args.data };
        const nestedProfile = data.profile;
        const nestedAnggota = data.anggota;
        const nestedPenulis = data.penulis;
        const nestedDokumen = data.dokumen;
        delete data.profile;
        delete data.anggota;
        delete data.penulis;
        delete data.dokumen;

        const idVal = data[pkField] ?? (autoIdFn ? autoIdFn() : uuid());
        const newRow: Row = {
          is_deleted: false,
          is_active: true,
          status: 0,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          ...data,
          [pkField]: idVal,
        };
        db[tableKey].push(newRow);

        if (tableKey === 'users' && nestedProfile?.create) {
          db.profiles.push({
            dp_id: uuid(),
            user_id: idVal,
            point_penelitian: 0,
            created_at: now,
            updated_at: now,
            ...nestedProfile.create,
          });
        }
        if (tableKey === 'penelitian' && nestedAnggota?.create) {
          for (const a of nestedAnggota.create) {
            db.anggotaPenelitian.push({
              anggota_id: uuid(),
              penelitian_id: idVal,
              status: true,
              ...a,
            });
          }
        }
        if (tableKey === 'penelitian' && nestedDokumen?.create) {
          for (const d of nestedDokumen.create) {
            db.dokumenPenelitian.push({
              dokumen_id: uuid(),
              penelitian_id: idVal,
              created_at: now,
              updated_at: now,
              ...d,
            });
          }
        }
        if (tableKey === 'publikasiKarya' && nestedPenulis?.create) {
          for (const p of nestedPenulis.create) {
            db.penulisPublikasi.push({
              penulis_id: uuid(),
              publikasi_id: idVal,
              ...p,
            });
          }
        }
        if (tableKey === 'publikasiKarya' && nestedDokumen?.create) {
          for (const d of nestedDokumen.create) {
            db.dokumenPublikasi.push({
              dokumen_id: uuid(),
              publikasi_id: idVal,
              created_at: now,
              updated_at: now,
              ...d,
            });
          }
        }
        if (tableKey === 'hki' && nestedPenulis?.create) {
          for (const p of nestedPenulis.create) {
            db.penulisHki.push({
              penulis_id: uuid(),
              hki_id: idVal,
              ...p,
            });
          }
        }
        if (tableKey === 'hki' && nestedDokumen?.create) {
          for (const d of nestedDokumen.create) {
            db.dokumenHki.push({
              dokumen_id: uuid(),
              hki_id: idVal,
              created_at: now,
              updated_at: now,
              ...d,
            });
          }
        }

        return getRelations(tableKey, newRow);
      },
      createMany: async (args: Row) => {
        const items: Row[] = args.data || [];
        for (const item of items) {
          db[tableKey].push({
            [pkField]: item[pkField] ?? (autoIdFn ? autoIdFn() : uuid()),
            created_at: new Date(),
            updated_at: new Date(),
            ...item,
          });
        }
        return { count: items.length };
      },
      update: async (args: Row) => {
        const target = db[tableKey].find((r) => matchWhere(tableKey, r, args.where));
        if (!target) throw new Error(`Row not found in ${String(tableKey)}`);
        const data = { ...args.data };
        const nestedProfile = data.profile;
        delete data.profile;

        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in (v as Row)) {
            target[k] = (target[k] || 0) + (v as Row).increment;
          } else {
            target[k] = v;
          }
        }
        target.updated_at = new Date();

        if (tableKey === 'users' && nestedProfile?.upsert) {
          const prof = db.profiles.find((p) => p.user_id === target.user_id);
          if (prof) {
            Object.assign(prof, nestedProfile.upsert.update, { updated_at: new Date() });
          } else {
            db.profiles.push({
              dp_id: uuid(),
              user_id: target.user_id,
              point_penelitian: 0,
              created_at: new Date(),
              updated_at: new Date(),
              ...nestedProfile.upsert.create,
            });
          }
        }

        return getRelations(tableKey, target);
      },
      updateMany: async (args: Row) => {
        const targets = db[tableKey].filter((r) => matchWhere(tableKey, r, args.where));
        for (const t of targets) {
          for (const [k, v] of Object.entries(args.data || {})) {
            if (v && typeof v === 'object' && 'increment' in (v as Row)) {
              t[k] = (t[k] || 0) + (v as Row).increment;
            } else {
              t[k] = v;
            }
          }
          t.updated_at = new Date();
        }
        return { count: targets.length };
      },
      upsert: async (args: Row) => {
        const existing = db[tableKey].find((r) => matchWhere(tableKey, r, args.where));
        if (existing) {
          Object.assign(existing, args.update, { updated_at: new Date() });
          return getRelations(tableKey, existing);
        }
        const idVal = args.create[pkField] ?? (autoIdFn ? autoIdFn() : uuid());
        const created = {
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null,
          ...args.create,
          [pkField]: idVal,
        };
        db[tableKey].push(created);
        return getRelations(tableKey, created);
      },
      delete: async (args: Row) => {
        const idx = db[tableKey].findIndex((r) => matchWhere(tableKey, r, args.where));
        if (idx === -1) throw new Error('Row not found');
        const [removed] = db[tableKey].splice(idx, 1);
        return removed;
      },
      deleteMany: async (args: Row = {}) => {
        const before = db[tableKey].length;
        (db as any)[tableKey] = db[tableKey].filter(
          (r) => !matchWhere(tableKey, r, args.where)
        );
        return { count: before - db[tableKey].length };
      },
    };
  }

  const client: any = {
    fakultas: makeDelegate('fakultas', 'fakultas_id'),
    prodi: makeDelegate('prodi', 'prodi_id'),
    user: makeDelegate('users', 'user_id'),
    userProfile: makeDelegate('profiles', 'dp_id'),
    kolaboratorExternal: makeDelegate('kolabExternal', 'ext_id'),
    kelompokBidang: makeDelegate('kelompokBidang', 'id', () => seqKelompok++),
    skimKegiatan: makeDelegate('skimKegiatan', 'id', () => seqSkim++),
    jenisDokumen: makeDelegate('jenisDokumen', 'id', () => seqJenisDok++),
    kategoriCapaian: makeDelegate('kategoriCapaian', 'capaian_id'),
    kategoriPublikasi: makeDelegate('kategoriPublikasi', 'id'),
    kategoriHki: makeDelegate('kategoriHki', 'id'),
    penelitian: makeDelegate('penelitian', 'penelitian_id'),
    anggotaPenelitian: makeDelegate('anggotaPenelitian', 'anggota_id'),
    dokumenPenelitian: makeDelegate('dokumenPenelitian', 'dokumen_id'),
    publikasiKarya: makeDelegate('publikasiKarya', 'publikasi_id'),
    penulisPublikasi: makeDelegate('penulisPublikasi', 'penulis_id'),
    dokumenPublikasi: makeDelegate('dokumenPublikasi', 'dokumen_id'),
    hki: makeDelegate('hki', 'hki_id'),
    penulisHki: makeDelegate('penulisHki', 'penulis_id'),
    dokumenHki: makeDelegate('dokumenHki', 'dokumen_id'),
    reviewLog: makeDelegate('reviewLogs', 'log_id'),
    $connect: async () => {},
    $disconnect: async () => {},
    $transaction: async (fnOrArray: any) => {
      if (typeof fnOrArray === 'function') {
        return fnOrArray(client);
      }
      return Promise.all(fnOrArray);
    },
  };

  return client as PrismaClient;
}
