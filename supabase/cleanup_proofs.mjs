/**
 * Script de nettoyage automatique des captures de preuve après 30 jours (Étape C).
 *
 * Prérequis :
 *   SUPABASE_URL=...
 *   SUPABASE_SERVICE_ROLE_KEY=... (uniquement côté serveur / tâche planifiée, jamais dans le frontend)
 *
 * Planification recommandée (cron quotidien à 03h00) :
 *   0 3 * * * node supabase/cleanup_proofs.mjs
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Variables manquantes : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requises.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});

function extractStoragePath(publicUrl) {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const marker = '/storage/v1/object/public/match-proofs/';
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0]);
}

async function run() {
  const cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: matches, error } = await supabase
    .from('matches')
    .select('id, proof_image_url, p1_proof_url, p2_proof_url, appeal_proof_url')
    .in('status', ['finished', 'cancelled'])
    .is('proofs_cleaned_at', null)
    .lt('updated_at', cutoffIso);

  if (error) {
    console.error('Erreur lors de la lecture des matchs expirés :', error.message);
    process.exit(1);
  }

  if (!matches || matches.length === 0) {
    console.log('Aucune capture expirée (> 30 jours) à supprimer.');
    return;
  }

  const pathsToDelete = [];
  const matchIds = [];

  for (const m of matches) {
    const urls = [m.proof_image_url, m.p1_proof_url, m.p2_proof_url, m.appeal_proof_url];
    let hasUrl = false;
    for (const u of urls) {
      const p = extractStoragePath(u);
      if (p) {
        pathsToDelete.push(p);
        hasUrl = true;
      } else if (u) {
        hasUrl = true;
      }
    }
    if (hasUrl) {
      matchIds.push(m.id);
    }
  }

  if (pathsToDelete.length > 0) {
    const { error: storageErr } = await supabase.storage
      .from('match-proofs')
      .remove(pathsToDelete);
    if (storageErr) {
      console.error('Erreur suppression Storage :', storageErr.message);
      process.exit(1);
    }
  }

  if (matchIds.length > 0) {
    const { error: dbErr } = await supabase
      .from('matches')
      .update({
        proof_image_url: null,
        p1_proof_url: null,
        p2_proof_url: null,
        appeal_proof_url: null,
        proofs_cleaned_at: new Date().toISOString(),
      })
      .in('id', matchIds);

    if (dbErr) {
      console.error('Erreur mise à jour base :', dbErr.message);
      process.exit(1);
    }
  }

  console.log(
    `Nettoyage terminé : ${pathsToDelete.length} image(s) supprimée(s) sur ${matchIds.length} match(s).`
  );
}

run();
