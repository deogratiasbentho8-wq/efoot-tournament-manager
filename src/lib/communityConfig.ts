const env = import.meta.env as Record<string, string | undefined>;

export const COMMUNITY_CONFIG = {
  // Lien du groupe / communauté WhatsApp (configurable via VITE_WHATSAPP_COMMUNITY_URL)
  whatsappCommunityUrl:
    env.VITE_WHATSAPP_COMMUNITY_URL?.trim() || 'https://wa.me/22900000000',
  // Numéro WhatsApp officiel des organisateurs / support (configurable via VITE_WHATSAPP_CONTACT_NUMBER)
  whatsappAdminNumber: env.VITE_WHATSAPP_CONTACT_NUMBER?.trim() || '+229 01 00 00 00 00',
  // Lien wa.me direct vers l'organisateur
  whatsappAdminHref: (() => {
    const raw = (env.VITE_WHATSAPP_CONTACT_NUMBER?.trim() || '2290100000000').replace(/[^\d]/g, '');
    return `https://wa.me/${raw || '2290100000000'}`;
  })(),
};
