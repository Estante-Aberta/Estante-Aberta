/* Sua Estante — service worker.
   A estante guarda a interface (página, capas, ícones e manifesto) para
   abrir como aplicativo e funcionar sem rede. Os textos dos livros moram
   em arquivos próprios (assets/livros/<livro>-<idioma>.js), baixados sob
   demanda: cada texto já aberto fica guardado no cache da interface
   (cache em tempo de uso), então livro já aberto continua legível sem
   internet. Texto nunca aberto não é baixado por antecipação.
   O áudio NÃO faz parte da estante: a narração de cada livro/idioma baixa
   em separado, só quando a pessoa pede (estilo conteúdo extra/DLC), e fica
   no cache de áudios 'estante-audio-v1', que as atualizações da estante
   nunca apagam. Sem baixar nada, cada parte toca pela rede, uma de cada
   vez, como sempre foi. */
var CACHE = 'sua-estante-v78';
var AUDIO_CACHE = 'estante-audio-v1';
var SHELL = [
  './',
  './index.html',
  './assets/manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/logo.webp',
  './assets/O%20Corti%C3%A7o.jpg',
  './assets/Noites%20Brancas.webp',
  './assets/gente-pobre-capa.webp',
  './assets/Dom%20Casmurro.webp',
  './assets/frankenstein-capa.webp',
  './assets/iracema-capa.webp',
  './assets/bras-cubas-capa.webp',
  './assets/ivan-ilitch-capa.webp',
  './assets/Pequeno%20Pr%C3%ADncipe.webp',
  './assets/O%20Pr%C3%ADncipe%20(2).webp',
  './assets/etica-capa.webp',
  './assets/Capa%20Esopo.webp',
  './assets/meditacoes-capa.webp',
  './assets/crime-e-castigo-capa.webp',
  './assets/ursula-capa.webp',
  './assets/alienista-capa.webp',
  './assets/freud-capa.webp',
  './assets/policarpo-capa.webp',
  './assets/jane-eyre-capa.webp',
  './assets/dorian-gray-capa.webp',
  './assets/ateneu-capa.webp'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // um a um: se algum caminho não existir neste endereço, os demais seguem
      return Promise.all(SHELL.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        // apaga caches antigos da interface, mas NUNCA o cache de áudios
        // baixados: ele é da pessoa, não da versão da estante
        if (k !== CACHE && k !== AUDIO_CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // áudio de outro endereço (a narração mora no archive.org): se a parte
  // já foi baixada (pacote DLC), entrega do aparelho, sem rede; se não
  // foi, deixa a rede responder normalmente
  if (url.origin !== self.location.origin) {
    if (/\.mp3($|\?)/i.test(url.pathname)) {
      // O streaming do elemento de áudio (destination 'audio') vai direto
      // para a rede, sem passar pelo service worker: com o
      // redirecionamento do archive.org no caminho, a passagem pelo SW
      // podia travar a reprodução em alguns aparelhos — o play não
      // tocava nada. Quem o SW atende aqui é o fetch() da página (baixar
      // partes para ouvir sem internet e o caminho reserva de
      // reprodução), servindo do cache o que já foi baixado.
      if (req.destination === 'audio') return;
      e.respondWith(
        caches.open(AUDIO_CACHE).then(function (c) {
          return c.match(req.url);
        }).then(function (hit) {
          return hit || fetch(req);
        }).catch(function () { return fetch(req); })
      );
    }
    return;
  }

  // áudio: se a parte já foi baixada (pacote DLC), entrega do aparelho,
  // sem rede; se não foi, busca na rede e NÃO guarda — guardar é só
  // quando a pessoa toca em baixar dentro do livro
  if (/\.mp3($|\?)/i.test(url.pathname)) {
    if (req.destination === 'audio') return;
    e.respondWith(
      caches.open(AUDIO_CACHE).then(function (c) {
        return c.match(req.url);
      }).then(function (hit) {
        if (hit) return hit;
        return fetch(req);
      }).catch(function () { return fetch(req); })
    );
    return;
  }

  if (req.mode === 'navigate') {
    // página: rede primeiro (versão nova sempre que houver rede),
    // cache como reserva para abrir sem rede
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  // texto de livro já aberto: entrega do aparelho na hora e atualiza por
  // trás quando houver rede (se o texto for corrigido numa versão nova,
  // a próxima abertura já pega a correção). Sem rede, vale o guardado.
  if (/\/assets\/livros\/[^/]+\.js$/.test(url.pathname)) {
    e.respondWith(
      caches.open(CACHE).then(function (c) {
        return c.match(req, { ignoreSearch: true }).then(function (hit) {
          var rede = fetch(req).then(function (res) {
            if (res && res.ok) c.put(req, res.clone());
            return res;
          });
          if (hit) {
            e.waitUntil(rede.catch(function () {}));
            return hit;
          }
          return rede;
        });
      })
    );
    return;
  }

  // demais arquivos da interface: cache primeiro, rede para completar
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
