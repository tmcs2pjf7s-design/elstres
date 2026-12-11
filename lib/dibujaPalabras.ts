/**
 * Palabras de "Dibuja y adivina" en castellano, catalán e inglés; se acepta
 * cualquiera de las tres. Las partidas guardan el índice: añadir palabras al
 * final no afecta, pero no reordenar ni borrar mientras haya partidas en curso.
 */
export const PALABRAS: { es: string; ca: string; en: string; alt?: string[] }[] = [
  { es: 'bocadillo', ca: 'entrepà', en: 'sandwich', alt: ['bocata', 'sandvitx'] },
  { es: 'cerveza', ca: 'cervesa', en: 'beer', alt: ['caña', 'birra'] },
  { es: 'salchicha', ca: 'salsitxa', en: 'sausage', alt: ['frankfurt', 'hot dog', 'perrito'] },
  { es: 'pizza', ca: 'pizza', en: 'pizza' },
  { es: 'hamburguesa', ca: 'hamburguesa', en: 'burger', alt: ['hamburger'] },
  { es: 'patatas fritas', ca: 'patates fregides', en: 'fries', alt: ['patatas', 'patates', 'chips', 'french fries'] },
  { es: 'helado', ca: 'gelat', en: 'ice cream' },
  { es: 'café', ca: 'cafè', en: 'coffee' },
  { es: 'tenedor', ca: 'forquilla', en: 'fork' },
  { es: 'botella', ca: 'ampolla', en: 'bottle' },
  { es: 'huevo', ca: 'ou', en: 'egg' },
  { es: 'plátano', ca: 'plàtan', en: 'banana', alt: ['banana'] },
  { es: 'manzana', ca: 'poma', en: 'apple' },
  { es: 'queso', ca: 'formatge', en: 'cheese' },
  { es: 'tarta', ca: 'pastís', en: 'cake', alt: ['pastel'] },
  { es: 'sol', ca: 'sol', en: 'sun' },
  { es: 'luna', ca: 'lluna', en: 'moon' },
  { es: 'estrella', ca: 'estrella', en: 'star' },
  { es: 'nube', ca: 'núvol', en: 'cloud' },
  { es: 'lluvia', ca: 'pluja', en: 'rain' },
  { es: 'arcoíris', ca: 'arc de sant martí', en: 'rainbow', alt: ['arco iris'] },
  { es: 'montaña', ca: 'muntanya', en: 'mountain' },
  { es: 'playa', ca: 'platja', en: 'beach' },
  { es: 'árbol', ca: 'arbre', en: 'tree' },
  { es: 'flor', ca: 'flor', en: 'flower' },
  { es: 'casa', ca: 'casa', en: 'house' },
  { es: 'coche', ca: 'cotxe', en: 'car' },
  { es: 'bicicleta', ca: 'bicicleta', en: 'bicycle', alt: ['bici', 'bike'] },
  { es: 'avión', ca: 'avió', en: 'plane', alt: ['airplane'] },
  { es: 'barco', ca: 'vaixell', en: 'boat', alt: ['ship', 'barca'] },
  { es: 'tren', ca: 'tren', en: 'train' },
  { es: 'cohete', ca: 'coet', en: 'rocket' },
  { es: 'perro', ca: 'gos', en: 'dog' },
  { es: 'gato', ca: 'gat', en: 'cat' },
  { es: 'pez', ca: 'peix', en: 'fish' },
  { es: 'pájaro', ca: 'ocell', en: 'bird' },
  { es: 'serpiente', ca: 'serp', en: 'snake' },
  { es: 'elefante', ca: 'elefant', en: 'elephant' },
  { es: 'jirafa', ca: 'girafa', en: 'giraffe' },
  { es: 'araña', ca: 'aranya', en: 'spider' },
  { es: 'mariposa', ca: 'papallona', en: 'butterfly' },
  { es: 'caracol', ca: 'cargol', en: 'snail' },
  { es: 'tortuga', ca: 'tortuga', en: 'turtle' },
  { es: 'pulpo', ca: 'pop', en: 'octopus' },
  { es: 'balón', ca: 'pilota', en: 'ball', alt: ['pelota'] },
  { es: 'portería', ca: 'porteria', en: 'goal' },
  { es: 'guitarra', ca: 'guitarra', en: 'guitar' },
  { es: 'tambor', ca: 'tambor', en: 'drum' },
  { es: 'gafas', ca: 'ulleres', en: 'glasses' },
  { es: 'sombrero', ca: 'barret', en: 'hat' },
  { es: 'zapato', ca: 'sabata', en: 'shoe' },
  { es: 'reloj', ca: 'rellotge', en: 'clock', alt: ['watch'] },
  { es: 'llave', ca: 'clau', en: 'key' },
  { es: 'teléfono', ca: 'telèfon', en: 'phone', alt: ['móvil', 'mòbil'] },
  { es: 'televisión', ca: 'televisió', en: 'tv', alt: ['tele', 'television'] },
  { es: 'lámpara', ca: 'làmpada', en: 'lamp' },
  { es: 'paraguas', ca: 'paraigua', en: 'umbrella' },
  { es: 'tijeras', ca: 'tisores', en: 'scissors' },
  { es: 'libro', ca: 'llibre', en: 'book' },
  { es: 'corazón', ca: 'cor', en: 'heart' },
  { es: 'fantasma', ca: 'fantasma', en: 'ghost' },
  { es: 'robot', ca: 'robot', en: 'robot' },
  { es: 'corona', ca: 'corona', en: 'crown' },
  { es: 'castillo', ca: 'castell', en: 'castle' },
  { es: 'muñeco de nieve', ca: 'ninot de neu', en: 'snowman' },
  { es: 'globo', ca: 'globus', en: 'balloon' },
  { es: 'regalo', ca: 'regal', en: 'gift', alt: ['present'] },
  { es: 'vela', ca: 'espelma', en: 'candle' },
  { es: 'escalera', ca: 'escala', en: 'ladder', alt: ['stairs'] },
  { es: 'puente', ca: 'pont', en: 'bridge' },
  { es: 'faro', ca: 'far', en: 'lighthouse' },
  { es: 'tienda de campaña', ca: 'tenda de campanya', en: 'tent', alt: ['tienda', 'tenda'] },
  { es: 'cactus', ca: 'cactus', en: 'cactus' },
  { es: 'seta', ca: 'bolet', en: 'mushroom', alt: ['champiñón'] },
  { es: 'zanahoria', ca: 'pastanaga', en: 'carrot' },
  { es: 'piña', ca: 'pinya', en: 'pineapple' },
  { es: 'sandía', ca: 'síndria', en: 'watermelon' },
  { es: 'pirata', ca: 'pirata', en: 'pirate' },
  { es: 'dinosaurio', ca: 'dinosaure', en: 'dinosaur' },
  { es: 'sirena', ca: 'sirena', en: 'mermaid' },
]

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñç ]/g, ' ')
    .replace(/^(el|la|los|las|un|una|unos|unas|l|els|les|uns|unes|the|a|an) /, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** La palabra y sus posibles singulares ("coches" → coches, coche, coch). */
function formas(s: string): string[] {
  return [s, s.replace(/s$/, ''), s.replace(/es$/, '')]
}

/** ¿El intento coincide con la palabra en alguno de los idiomas (o sus alternativas)? */
export function esAcierto(intento: string, indice: number): boolean {
  const p = PALABRAS[indice]
  if (!p) return false
  const i = normalizar(intento)
  if (!i) return false
  return [p.es, p.ca, p.en, ...(p.alt ?? [])].some(v => {
    const fn = formas(normalizar(v))
    return formas(i).some(f => fn.includes(f))
  })
}

/** Normaliza para avisar de que un intento "casi" acierta (sin revelarlo). */
export function casiAcierto(intento: string, indice: number): boolean {
  const p = PALABRAS[indice]
  if (!p) return false
  const i = normalizar(intento)
  return i.length >= 3 && [p.es, p.ca, p.en].some(v => {
    const n = normalizar(v)
    return n !== i && (n.includes(i) || i.includes(n)) && Math.abs(n.length - i.length) <= 3
  })
}
