import type { DeepPartial } from '../merge';
import type { Catalog } from './fr-FR';

// Latin American Spanish: only the texts that differ from es-ES
// (ingresar, agregar, configuración, calificación, promedio, preterite instead of the perfect tense).
export const esLatamDiff: DeepPartial<Catalog> = {
  auth: {
    emailError: 'Ingresa un correo electrónico válido.',
    error: 'No se pudo iniciar sesión. Vuelve a intentarlo en un momento.',
    errors: {
      invalidEmail: 'Ingresa un correo electrónico válido.',
      network: 'No hay conexión. Revisa tu red y vuelve a intentarlo.',
      userDisabled: 'Esta cuenta fue desactivada.',
      resetNeedsEmail: 'Ingresa tu correo electrónico para recibir el enlace de recuperación.',
      profileSave: 'No se guardó el perfil. Vuelve a intentarlo.',
    },
    displayNameError: 'Ingresa un nombre de entre 2 y 40 caracteres.',
    forgot: '¿Olvidaste la contraseña?',
  },
  home: {
    noActiveBody: 'Inicia el cronómetro o agrega una partida que jugaste antes.',
  },
  games: {
    ratingHidden_one: '{{count}} calificación · promedio oculto',
    ratingHidden_many: '{{count}} calificaciones · promedio oculto',
    ratingHidden_other: '{{count}} calificaciones · promedio oculto',
    ratingHidden_zero: '{{count}} calificaciones · promedio oculto',
    ratingVisible_one: '{{average}}/5 · {{count}} calificación',
    ratingVisible_many: '{{average}}/5 · {{count}} calificaciones',
    ratingVisible_other: '{{average}}/5 · {{count}} calificaciones',
  },
  friends: {
    guestHint: 'Privados y reutilizables, sin cuenta ni calificación.',
    noResults: 'No se encontró ningún nombre de usuario.',
    removeBody: 'Esta persona dejará de estar en tu lista de amigos. Sus partidas en común se conservarán.',
    exactHandle: 'Ingresa el nombre de usuario exacto, sin la @.',
    requestFailed: 'No se pudo enviar la solicitud. Vuelve a intentarlo.',
    requestNotFound: 'Ningún jugador usa @{{handle}}. Revisa el nombre de usuario exacto.',
    requestSelf: 'No puedes agregarte a ti mismo.',
    requestNetwork: 'No hay conexión. Revisa tu red y vuelve a intentarlo.',
  },
  profile: {
    settings: 'Configuración y privacidad',
  },
  newGame: {
    past: 'Agregar después de jugar',
    addGuest: 'Agregar este invitado',
    addSecondCommander: 'Agregar un segundo comandante',
    addPast: 'Agregar al historial',
    minPlayers: 'Agrega al menos otro jugador.',
    customFormatRequired: 'Ingresa el nombre del formato.',
    durationError: 'Ingresa una duración de entre 1 y 1440 minutos.',
    commanderSearchError: 'Falló la búsqueda en Scryfall. Revisa tu conexión y vuelve a intentarlo.',
    commanderNoResults: 'No se encontró ningún comandante con esta búsqueda.',
  },
  live: {
    chooseWinner: '¿Quién ganó?',
    resultSaveError: 'No se guardó el resultado. Revisa tu conexión y vuelve a intentarlo.',
    rate: 'Tu calificación',
    rateHelp: 'A partir de dos calificaciones solo se verá el promedio.',
    submitRating: 'Enviar mi calificación',
    ratingSubmitted: 'Calificación enviada: {{score}} de 5. Ya no se puede cambiar.',
    ratingError: 'No se envió la calificación. Revisa tu conexión y vuelve a elegir una calificación.',
    inviteError: 'No se pudo guardar tu respuesta. Vuelve a intentarlo.',
  },
  tracker: {
    lifeHint: 'Toca las vidas para ingresar un valor. Mantén presionado − o + para cambiarlas de 10 en 10.',
    increaseLife: 'Agregar una vida',
    holdForTen: 'Mantén presionado para cambiar de diez en diez.',
    increaseLifeBy_one: 'Agregar {{count}} vida',
    increaseLifeBy_many: 'Agregar {{count}} vidas',
    increaseLifeBy_other: 'Agregar {{count}} vidas',
    directEdit: 'Ingresar valor',
    commanderTaxHelp: 'El costo adicional aumenta en 2 cada vez que este comandante se lanza de nuevo desde la zona de mando.',
    commanderDamageHelp: 'Cada punto agregado también quita una vida. El umbral oficial es de 21 del mismo comandante.',
  },
  editGame: {
    addPlayer: 'Agregar a {{name}} a la partida',
    saveError: 'No se guardaron las correcciones. Revisa tu conexión y vuelve a intentarlo.',
  },
  notifications: {
    kinds: {
      friendRequest: 'Recibiste una solicitud de amistad.',
      ratingReminder: 'Una partida terminada espera tu calificación.',
      gameUpdated: 'Se corrigieron los datos de una partida.',
    },
  },
  settings: {
    title: 'Configuración',
    purchaseError: 'No se completó la compra. Vuelve a intentarlo más tarde.',
    deleteError: 'No se eliminó la cuenta. Revisa tu conexión y vuelve a intentarlo.',
    deleteWrongPassword: 'Contraseña incorrecta. No se eliminó la cuenta.',
    confirmPasswordBody: 'Por tu seguridad, ingresa tu contraseña antes de eliminar tu cuenta definitivamente.',
    support: 'Contactar a soporte',
  },
};
