// web/src/tutor/chatDirector.js
// Director único de mensajes (Celular: Diego y Valeria en vivo desde icpcRlEngine)
// y Correos formales (Docente + Banco Nexus) para CampusOS Nivel 1.

import nivel1 from '../../../content/nivel1.json';

const STORAGE_CHAT = 'campusos_chat_director_v1';
const STORAGE_MAIL = 'campusos_mail_director_v1';

function horaActual() {
  try {
    return new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '10:20';
  }
}

function crearEstadoInicialChat() {
  const ini = nivel1.celular_inicio;
  return {
    mensajes: ini.mensajes_iniciales.map((m, i) => ({
      id: `init_${i}`,
      de: m.de,
      texto: m.texto,
      hora: ini.hora || '10:20',
      propio: false,
    })),
    opcionesPendientes: ini.opciones.map((o) => ({
      id: o.id,
      texto: o.texto,
      respuesta: o.respuesta,
    })),
    eventosEmitidos: [],
    noLeidos: ini.mensajes_iniciales.length,
    ultimaNotif: null,
  };
}

function crearEstadoInicialCorreos() {
  return [
    {
      id: 'mail_docente_inicio',
      de: 'Prof. Ricardo Rojas (Bases de Datos)',
      asunto: '⚠️ Caso urgente: alguien alteró las notas antes del parcial',
      hora: '10:18',
      leido: false,
      cuerpo:
        'Necesito tu ayuda en el laboratorio.\n\nAlguien accedió a la base de datos de la facultad y filtró registros antes del parcial. Si no identificamos al responsable con SQL antes del cierre, el decano anulará el examen.\n\nSigue las 5 pistas en Práctica SQL (SELECT → WHERE → BETWEEN/LIKE/IN → ORDER BY/DISTINCT → Reporte final). Cuando te sientas listo tras revisar tus apuntes, puedes activar el Duelo ICPC contra Diego y Valeria.',
      accion: { etiqueta: 'Investigar en Práctica SQL →', appId: 'academy' },
    },
  ];
}

class ChatDirector {
  constructor() {
    this.chat = this._cargarChat();
    this.correos = this._cargarCorreos();
    this._ultimoLider = null;
    this._ultimosResueltos = { jugador: 0, diego: 0, valeria: 0 };
    this._ultimosErrores = { diego: 0, valeria: 0 };
    this._bindEvents();
  }

  _cargarChat() {
    try {
      const raw = localStorage.getItem(STORAGE_CHAT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.mensajes)) return parsed;
      }
    } catch { /* ignore */ }
    return crearEstadoInicialChat();
  }

  _cargarCorreos() {
    try {
      const raw = localStorage.getItem(STORAGE_MAIL);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch { /* ignore */ }
    return crearEstadoInicialCorreos();
  }

  _guardar() {
    try {
      localStorage.setItem(STORAGE_CHAT, JSON.stringify(this.chat));
      localStorage.setItem(STORAGE_MAIL, JSON.stringify(this.correos));
    } catch { /* ignore */ }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:chat-director-update', { detail: this.getEstado() }));
    }
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;

    // Escucha el avance REAL en vivo de los agentes RL (Diego = Q-Learning, Valeria = SARSA)
    window.addEventListener('nexus:icpc-update', (e) => {
      const st = e.detail;
      if (!st?.ranking?.length) return;
      this._procesarIcpcEnVivo(st.ranking);
    });

    // Reacción de Diego cuando el jugador activa Tiempo Muerto (racha x3)
    window.addEventListener('nexus:tiempo-muerto', () => {
      if (this.chat.eventosEmitidos.includes('tiempo_muerto_1')) return;
      this.chat.eventosEmitidos.push('tiempo_muerto_1');
      setTimeout(() => {
        this.recibirMensaje({
          de: 'Diego',
          texto: '¡Ey! ¿Por qué se me congeló la pantalla?! 😭 ¿Qué poder usaste?',
          opciones: [
            {
              id: 'resp_tm_a',
              texto: 'Racha x3: Tiempo Muerto táctico 😎',
              respuesta: [{ de: 'Valeria', texto: 'Jajaja qué abuso, aprovecha esos 30 segundos!' }],
            },
          ],
        });
      }, 1500);
    });

    // Cuando el jugador completa un bloque
    window.addEventListener('nexus:mision-resuelta', (e) => {
      const id = e.detail?.id || '';
      const m = String(id).match(/b(\d)/i);
      const num = m ? parseInt(m[1], 10) : 0;
      if (num === 4) {
        this._agregarCorreo({
          id: 'mail_docente_parcial',
          de: 'Prof. Ricardo Rojas (Bases de Datos)',
          asunto: '⚠️ Bloque 5 habilitado: El Parcial (5 minutos)',
          hora: horaActual(),
          leido: false,
          cuerpo:
            'Excelente avance. Ya estás habilitado para el Bloque 5 (El Parcial integrador).\n\nTienes 5 minutos para resolver la consulta final sin duplicados. ¡Mucho éxito!',
          accion: { etiqueta: 'Ir al Parcial →', appId: 'academy' },
        });
      }
      if (num === 5) {
        const cf = nivel1.correo_final;
        this._agregarCorreo({
          id: 'mail_pasantia_nexus',
          de: cf?.de || 'Selección y Talento · Banco Nexus',
          asunto: cf?.asunto || 'Recomendación para programa de pasantías',
          hora: horaActual(),
          leido: false,
          cuerpo: cf?.cuerpo || 'Felicidades por aprobar el parcial de SQL. Te invitamos a Banco Nexus (Nivel 2).',
          accion: { etiqueta: 'Ver resultados →', appId: 'academy' },
        });
      }
    });
  }

  _procesarIcpcEnVivo(ranking) {
    const jug = ranking.find((r) => r.id === 'jugador');
    const diego = ranking.find((r) => r.id === 'diego');
    const valeria = ranking.find((r) => r.id === 'valeria');
    if (!jug || !diego || !valeria) return;

    const lider = ranking[0];

    // 1. Valeria aprueba su primer bloque y toma liderazgo real
    if (
      valeria.resueltos > this._ultimosResueltos.valeria &&
      !this.chat.eventosEmitidos.includes(`val_b${valeria.resueltos}`)
    ) {
      const b = valeria.resueltos;
      this.chat.eventosEmitidos.push(`val_b${b}`);
      const esLider = lider.id === 'valeria';
      this.recibirMensaje({
        de: 'Valeria',
        texto: esLider
          ? `¡Listo el Bloque ${b}! Acabo de ponerme 1.ª en el ranking en vivo 😏 ¿cómo van ustedes?`
          : `Ya pasé el Bloque ${b} (${valeria.resueltos}/5). ¡No se queden atrás!`,
        opciones:
          b === 1
            ? [
                {
                  id: `resp_val_${b}_a`,
                  texto: '¡Qué rápida! Ahí te alcanzo en un segundo.',
                  respuesta: [{ de: 'Valeria', texto: 'Eso quiero ver 😄 revisa bien el Visor E-R que ayuda un montón.' }],
                },
                {
                  id: `resp_val_${b}_b`,
                  texto: 'Me trabé un poco con las columnas, ¿algún consejo?',
                  respuesta: [
                    { de: 'Valeria', texto: 'Abre el botón "🎬 Ver explicación" en tu editor, pausa el ranking y lo explica súper claro.' },
                  ],
                },
              ]
            : null,
      });
    }

    // 2. Diego aprueba un bloque real
    if (
      diego.resueltos > this._ultimosResueltos.diego &&
      !this.chat.eventosEmitidos.includes(`die_b${diego.resueltos}`)
    ) {
      const b = diego.resueltos;
      this.chat.eventosEmitidos.push(`die_b${b}`);
      const esLider = lider.id === 'diego';
      this.recibirMensaje({
        de: 'Diego',
        texto: esLider
          ? `¡Bum! Bloque ${b} resuelto y liderando el ranking ICPC 🔥`
          : `Por fin saqué el Bloque ${b} 😅 ya llevo ${diego.resueltos}/5.`,
        opciones:
          b === 2
            ? [
                {
                  id: `resp_die_${b}_a`,
                  texto: '¡Bien ahí! Yo también voy por el filtro WHERE.',
                  respuesta: [{ de: 'Diego', texto: '¡Dale! Ojo con confundir AND con OR que suma penalización.' }],
                },
                {
                  id: `resp_die_${b}_b`,
                  texto: '¿Cómo hiciste el WHERE? No me sale.',
                  respuesta: [{ de: 'Diego', texto: 'Revisa la Ficha 4 de Apuntes en tu escritorio o pregúntale al Tutor RL.' }],
                },
              ]
            : null,
      });
    }

    // 3. Diego comete varios errores reales (Q-Learning explorando)
    const errDiego = diego.bloques.reduce((s, x) => s + x.errores, 0);
    if (errDiego >= 2 && this._ultimosErrores.diego < 2 && !this.chat.eventosEmitidos.includes('die_err2')) {
      this.chat.eventosEmitidos.push('die_err2');
      this.recibirMensaje({
        de: 'Diego',
        texto: `Agh, fallé otra vez y me comí +20s de penalización en el ranking 😫`,
        opciones: [
          {
            id: 'resp_die_err_a',
            texto: 'Jajaja tranquilo, mira tus apuntes primero.',
            respuesta: [{ de: 'Diego', texto: 'Tienes razón, por ir rápido me equivoco más.' }],
          },
          {
            id: 'resp_die_err_b',
            texto: 'Aprovecho para pasarte en el marcador 😎',
            respuesta: [{ de: 'Valeria', texto: 'Jajaja así se compite, ¡a darle!' }],
          },
        ],
      });
    }

    // 4. El jugador toma el 1.º puesto real!
    if (
      lider.id === 'jugador' &&
      jug.resueltos >= 1 &&
      this._ultimoLider &&
      this._ultimoLider !== 'jugador' &&
      !this.chat.eventosEmitidos.includes(`jug_lider_${jug.resueltos}`)
    ) {
      this.chat.eventosEmitidos.push(`jug_lider_${jug.resueltos}`);
      this.recibirMensaje({
        de: 'Diego',
        texto: `¡Oye! Acabas de pasarnos y te pusiste 1.º en el ranking con ${jug.resueltos}/5 🤯`,
        opciones: [
          {
            id: `resp_lid_${jug.resueltos}_a`,
            texto: '¡Para que vean que sí estudié! 💪',
            respuesta: [{ de: 'Valeria', texto: '¡Crack! No te confíes que ya llego al Parcial.' }],
          },
        ],
      });
    }

    this._ultimoLider = lider.id;
    this._ultimosResueltos = {
      jugador: jug.resueltos,
      diego: diego.resueltos,
      valeria: valeria.resueltos,
    };
    this._ultimosErrores = {
      diego: errDiego,
      valeria: valeria.bloques.reduce((s, x) => s + x.errores, 0),
    };
  }

  recibirMensaje({ de, texto, opciones = null }) {
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      de,
      texto,
      hora: horaActual(),
      propio: false,
    };
    this.chat.mensajes = [...this.chat.mensajes, msg];
    if (opciones && opciones.length) {
      this.chat.opcionesPendientes = opciones;
    }
    this.chat.noLeidos = (this.chat.noLeidos || 0) + 1;
    this.chat.ultimaNotif = { id: msg.id, de, texto, hora: 'ahora', tipo: 'chat' };
    this._guardar();
    window.fx?.play?.('ring');
  }

  responder(opcion) {
    if (!opcion) return;
    const h = horaActual();
    this.chat.mensajes = [
      ...this.chat.mensajes,
      { id: `you_${Date.now()}`, de: 'Tú', texto: opcion.texto, hora: h, propio: true },
    ];
    this.chat.opcionesPendientes = [];
    this.chat.ultimaNotif = null;
    this._guardar();
    window.fx?.play?.('tecla');

    if (opcion.id === 'resp_die_err_b') {
      window.dispatchEvent(new CustomEvent('nexus:diego-picado'));
    }

    // Respuesta de los compañeros con ligero delay natural
    const resps = Array.isArray(opcion.respuesta) ? opcion.respuesta : [];
    resps.forEach((r, idx) => {
      setTimeout(() => {
        this.chat.mensajes = [
          ...this.chat.mensajes,
          { id: `rep_${Date.now()}_${idx}`, de: r.de, texto: r.texto, hora: horaActual(), propio: false },
        ];
        this._guardar();
        window.fx?.play?.('notificacion');
      }, 650 * (idx + 1));
    });
  }

  marcarLeido() {
    this.chat.noLeidos = 0;
    this.chat.ultimaNotif = null;
    this._guardar();
  }

  descartarNotif() {
    this.chat.ultimaNotif = null;
    this._guardar();
  }

  _agregarCorreo(correo) {
    if (this.correos.some((c) => c.id === correo.id)) return;
    this.correos = [correo, ...this.correos];
    this.chat.ultimaNotif = {
      id: correo.id,
      de: correo.de,
      texto: correo.asunto,
      hora: 'ahora',
      tipo: 'mail',
    };
    this._guardar();
    window.fx?.play?.('notificacion');
  }

  marcarCorreoLeido(id) {
    this.correos = this.correos.map((c) => (c.id === id ? { ...c, leido: true } : c));
    this._guardar();
  }

  resetear() {
    this.chat = crearEstadoInicialChat();
    this.correos = crearEstadoInicialCorreos();
    this._ultimoLider = null;
    this._ultimosResueltos = { jugador: 0, diego: 0, valeria: 0 };
    this._ultimosErrores = { diego: 0, valeria: 0 };
    try {
      localStorage.removeItem(STORAGE_CHAT);
      localStorage.removeItem(STORAGE_MAIL);
      localStorage.removeItem('campusos_chat_v1');
    } catch { /* ignore */ }
    this._guardar();
  }

  getEstado() {
    return {
      chat: { ...this.chat },
      correos: [...this.correos],
      correosNoLeidos: this.correos.filter((c) => !c.leido).length,
    };
  }
}

export const chatDirector = new ChatDirector();
