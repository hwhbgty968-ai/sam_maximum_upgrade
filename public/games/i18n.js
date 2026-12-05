/* Ezer Arcade translations: Spanish, French, German, Portuguese, Japanese. Menus, buttons, modes and common messages. */
(function(){
if(window.__ezI18n)return;
var LANGS=[['en','English'],['es','Español'],['fr','Français'],['de','Deutsch'],['pt','Português'],['ja','日本語']];
var KEY='arcade.lang.v1',lang='en';
try{lang=localStorage.getItem(KEY)||'';}catch(e){}
if(!lang){var n=(navigator.language||'en').slice(0,2).toLowerCase();lang='en';}
if(!LANGS.some(function(l){return l[0]===lang}))lang='en';
var RAW=`Arcade	Arcade	Arcade	Arcade	Arcade	アーケード
Back to the Arcade	Volver al Arcade	Retour à l'Arcade	Zurück zum Arcade	Voltar ao Arcade	アーケードに戻る
← Back to the Arcade	← Volver al Arcade	← Retour à l'Arcade	← Zurück zum Arcade	← Voltar ao Arcade	← アーケードに戻る
← Exit to Arcade	← Salir al Arcade	← Quitter vers l'Arcade	← Zum Arcade verlassen	← Sair para o Arcade	← アーケードへ戻る
Exit to Arcade	Salir al Arcade	Quitter vers l'Arcade	Zum Arcade verlassen	Sair para o Arcade	アーケードへ戻る
Pause	Pausa	Pause	Pause	Pausa	一時停止
Paused	En pausa	En pause	Pausiert	Em pausa	一時停止中
Premium game	Juego Premium	Jeu Premium	Premium-Spiel	Jogo Premium	プレミアムゲーム
This game is part of Ezer Premium. Upgrade your plan to play it, and every other premium game.	Este juego es parte de Ezer Premium. Mejora tu plan para jugarlo, y todos los demás juegos premium.	Ce jeu fait partie d'Ezer Premium. Passe à un forfait supérieur pour y jouer, ainsi qu'à tous les autres jeux premium.	Dieses Spiel gehört zu Ezer Premium. Wechsle deinen Tarif, um es und alle anderen Premium-Spiele zu spielen.	Este jogo faz parte do Ezer Premium. Melhore seu plano para jogá-lo, e todos os outros jogos premium.	このゲームはEzer Premiumの一部です。プランをアップグレードすると、このゲームと他のすべてのプレミアムゲームで遊べます。
Upgrade on Ezer	Mejorar en Ezer	Passer au supérieur sur Ezer	Bei Ezer upgraden	Melhorar no Ezer	Ezerでアップグレード
Sign in to play	Inicia sesión para jugar	Connecte-toi pour jouer	Zum Spielen anmelden	Entre para jogar	ログインして遊ぶ
Sign in on Ezer	Inicia sesión en Ezer	Connecte-toi sur Ezer	Bei Ezer anmelden	Entre no Ezer	Ezerにログイン
Could not check your plan	No se pudo comprobar tu plan	Impossible de vérifier ton forfait	Tarif konnte nicht geprüft werden	Não foi possível verificar seu plano	プランを確認できませんでした
Try again	Intentar de nuevo	Réessayer	Erneut versuchen	Tentar de novo	もう一度試す
coins	monedas	pièces	Münzen	moedas	コイン
# FPS	# FPS	# FPS	# FPS	# FPS	# FPS
Back	Atrás	Retour	Zurück	Voltar	戻る
How to play	Cómo jugar	Comment jouer	Spielanleitung	Como jogar	遊び方
Menu	Menú	Menu	Menü	Menu	メニュー
Main menu	Menú principal	Menu principal	Hauptmenü	Menu principal	メインメニュー
Records	Récords	Records	Rekorde	Recordes	記録
Settings	Ajustes	Réglages	Einstellungen	Configurações	設定
Achievements #/#	Logros #/#	Succès #/#	Erfolge #/#	Conquistas #/#	実績 #/#
Achievements	Logros	Succès	Erfolge	Conquistas	実績
Again	Otra vez	Encore	Nochmal	De novo	もう一度
Quit to menu	Salir al menú	Quitter vers le menu	Zum Menü	Sair para o menu	メニューへ戻る
Restart	Reiniciar	Recommencer	Neustart	Reiniciar	リスタート
Restart run	Reiniciar carrera	Recommencer la course	Lauf neu starten	Reiniciar corrida	最初からやり直す
Season Lv # · Mix #/#	Temporada Nv # · Mezcla #/#	Saison Niv. # · Mix #/#	Saison Lv. # · Mix #/#	Temporada Nv # · Mix #/#	シーズン Lv # · ミックス #/#
Share score card	Compartir tarjeta de puntuación	Partager la carte de score	Punktekarte teilen	Compartilhar cartão de pontos	スコアカードを共有
Skins shop	Tienda de skins	Boutique de skins	Skin-Shop	Loja de skins	スキンショップ
Skins	Skins	Skins	Skins	Skins	スキン
Shop	Tienda	Boutique	Shop	Loja	ショップ
Sound	Sonido	Son	Ton	Som	サウンド
Sound: On	Sonido: Sí	Son : activé	Ton: An	Som: Ligado	サウンド: オン
Sound: Off	Sonido: No	Son : désactivé	Ton: Aus	Som: Desligado	サウンド: オフ
Sound effects	Efectos de sonido	Effets sonores	Soundeffekte	Efeitos sonoros	効果音
Toggle sound	Activar o desactivar sonido	Activer/couper le son	Ton ein/aus	Ligar/desligar som	サウンド切替
Music	Música	Musique	Musik	Música	ミュージック
Music on	Música activada	Musique activée	Musik an	Música ligada	音楽オン
Music: On	Música: Sí	Musique : activée	Musik: An	Música: Ligada	ミュージック: オン
Music: Off	Música: No	Musique : désactivée	Musik: Aus	Música: Desligada	ミュージック: オフ
On	Sí	Activé	An	Ligado	オン
Off	No	Désactivé	Aus	Desligado	オフ
Difficulty	Dificultad	Difficulté	Schwierigkeit	Dificuldade	難易度
Difficulty: Pro	Dificultad: Pro	Difficulté : Pro	Schwierigkeit: Profi	Dificuldade: Pro	難易度: プロ
Difficulty: Casual	Dificultad: Casual	Difficulté : Décontractée	Schwierigkeit: Entspannt	Dificuldade: Casual	難易度: カジュアル
Difficulty: Insane	Dificultad: Locura	Difficulté : Démente	Schwierigkeit: Wahnsinn	Dificuldade: Insana	難易度: クレイジー
Pro	Pro	Pro	Profi	Pro	プロ
Casual	Casual	Décontracté	Entspannt	Casual	カジュアル
Insane	Locura	Démentiel	Wahnsinn	Insano	クレイジー
Easy	Fácil	Facile	Leicht	Fácil	かんたん
Medium	Medio	Moyen	Mittel	Médio	ふつう
Hard	Difícil	Difficile	Schwer	Difícil	むずかしい
The standard game. Scores are ranked	El juego estándar. Las puntuaciones cuentan para el ranking	Le jeu standard. Les scores sont classés	Das normale Spiel. Punkte kommen in die Rangliste	O jogo padrão. As pontuações entram no ranking	標準のゲーム。スコアはランキングに載ります
Close	Cerrar	Fermer	Schließen	Fechar	閉じる
Graphics	Gráficos	Graphismes	Grafik	Gráficos	グラフィック
Graphics: High	Gráficos: Altos	Graphismes : Élevés	Grafik: Hoch	Gráficos: Altos	グラフィック: 高
Graphics: Medium	Gráficos: Medios	Graphismes : Moyens	Grafik: Mittel	Gráficos: Médios	グラフィック: 中
Graphics: Low	Gráficos: Bajos	Graphismes : Faibles	Grafik: Niedrig	Gráficos: Baixos	グラフィック: 低
High	Altos	Élevés	Hoch	Altos	高
Low	Bajos	Faibles	Niedrig	Baixos	低
Photo mode	Modo foto	Mode photo	Fotomodus	Modo foto	フォトモード
Save	Guardar	Enregistrer	Speichern	Salvar	保存
Save photo	Guardar foto	Enregistrer la photo	Foto speichern	Salvar foto	写真を保存
Share	Compartir	Partager	Teilen	Compartilhar	共有
This game needs WebGL, which this browser has switched off.	Este juego necesita WebGL, que este navegador tiene desactivado.	Ce jeu nécessite WebGL, que ce navigateur a désactivé.	Dieses Spiel braucht WebGL, das dieser Browser abgeschaltet hat.	Este jogo precisa de WebGL, que este navegador desativou.	このゲームにはWebGLが必要ですが、このブラウザでは無効になっています。
Cool	Frío	Froid	Kühl	Frio	クール
Mono	Mono	Mono	Mono	Mono	モノ
Noir	Noir	Noir	Noir	Noir	ノワール
Normal	Normal	Normal	Normal	Normal	ノーマル
Vivid	Vívido	Vif	Lebendig	Vívido	ビビッド
Warm	Cálido	Chaud	Warm	Quente	ウォーム
Keyboard	Teclado	Clavier	Tastatur	Teclado	キーボード
Keyboard:	Teclado:	Clavier :	Tastatur:	Teclado:	キーボード:
Phone	Móvil	Téléphone	Handy	Celular	スマホ
On a phone	En el móvil	Sur téléphone	Auf dem Handy	No celular	スマホの場合
# Player	# jugador	# joueur	# Spieler	# jogador	#人プレイ
# Players	# jugadores	# joueurs	# Spieler	# jogadores	#人プレイ
2 Player	2 jugadores	2 joueurs	2 Spieler	2 jogadores	2人プレイ
Daily Challenge	Reto diario	Défi du jour	Tägliche Herausforderung	Desafio diário	デイリーチャレンジ
Daily challenge	Reto diario	Défi du jour	Tägliche Herausforderung	Desafio diário	デイリーチャレンジ
Daily Track	Pista diaria	Piste du jour	Tagesstrecke	Pista diária	デイリーコース
Daily Map	Mapa diario	Carte du jour	Tageskarte	Mapa diário	デイリーマップ
Daily Shift	Turno diario	Service du jour	Tagesschicht	Turno diário	デイリーシフト
Daily Five	Cinco diarios	Les cinq du jour	Tägliche Fünf	Cinco diários	デイリー5問
Daily Streak	Racha diaria	Série quotidienne	Tagesserie	Sequência diária	デイリー連続記録
Daily Hot Lap	Vuelta rápida diaria	Tour rapide du jour	Tägliche Schnellrunde	Volta rápida diária	デイリーホットラップ
Daily Run	Carrera diaria	Course du jour	Tageslauf	Corrida diária	デイリーラン
Daily Puzzle	Puzle diario	Puzzle du jour	Tägliches Rätsel	Quebra-cabeça diário	デイリーパズル
Daily Word	Palabra diaria	Mot du jour	Wort des Tages	Palavra diária	今日の単語
Daily word	Palabra diaria	Mot du jour	Wort des Tages	Palavra diária	今日の単語
Daily Round	Ronda diaria	Manche du jour	Tagesrunde	Rodada diária	デイリーラウンド
Daily Level	Nivel diario	Niveau du jour	Tageslevel	Nível diário	デイリーレベル
Daily Stage	Etapa diaria	Étape du jour	Tagesetappe	Etapa diária	デイリーステージ
Daily Dive	Salto diario	Plongeon du jour	Tagessprung	Salto diário	デイリーダイブ
Daily Island	Isla diaria	Île du jour	Tagesinsel	Ilha diária	デイリーアイランド
Daily Catch	Captura diaria	Prise du jour	Tagesfang	Pesca diária	デイリーフィッシュ
Daily Job	Trabajo diario	Mission du jour	Tagesauftrag	Trabalho diário	デイリーミッション
Daily Lane	Pista diaria	Piste du jour	Tagesbahn	Pista diária	デイリーレーン
Daily Line	Línea diaria	Ligne du jour	Tageslinie	Linha diária	デイリーライン
Daily Rack	Rack diario	Rack du jour	Tägliches Rack	Rack diário	デイリーラック
Daily Wave	Ola diaria	Vague du jour	Tageswelle	Onda diária	デイリーウェーブ
Daily Arena	Arena diaria	Arène du jour	Tagesarena	Arena diária	デイリーアリーナ
Daily Circuit	Circuito diario	Circuit du jour	Tagesstrecke	Circuito diário	デイリーサーキット
Daily Jumps	Saltos diarios	Sauts du jour	Tagessprünge	Saltos diários	デイリージャンプ
Daily Vault	Cámara diaria	Coffre du jour	Tagestresor	Cofre diário	デイリー金庫
Endless	Sin fin	Sans fin	Endlos	Sem fim	エンドレス
Endless Street	Calle sin fin	Rue sans fin	Endlose Straße	Rua sem fim	エンドレスストリート
Practice	Práctica	Entraînement	Training	Treino	練習
Freeride	Libre	Free ride	Freeride	Freeride	フリーライド
Night Shift	Turno de noche	Service de nuit	Nachtschicht	Turno da noite	ナイトシフト
Session	Sesión	Session	Session	Sessão	セッション
Race	Carrera	Course	Rennen	Corrida	レース
Race Run	Carrera	Course	Rennlauf	Corrida	レースラン
Career	Carrera profesional	Carrière	Karriere	Carreira	キャリア
Competition	Competición	Compétition	Wettbewerb	Competição	コンペ
Free Flight	Vuelo libre	Vol libre	Freier Flug	Voo livre	フリーフライト
Rush Hour	Hora punta	Heure de pointe	Stoßzeit	Hora do rush	ラッシュアワー
Battle Royale	Battle Royale	Battle Royale	Battle Royale	Battle Royale	バトルロイヤル
Duos	Dúos	Duos	Duos	Duplas	デュオ
Squads	Escuadrones	Escouades	Squads	Esquadrões	スクワッド
Missions	Misiones	Missions	Missionen	Missões	ミッション
Badges	Insignias	Badges	Abzeichen	Distintivos	バッジ
Done	Hecho	Terminé	Fertig	Pronto	完了
Jump	Saltar	Sauter	Springen	Pular	ジャンプ
JUMP	SALTAR	SAUTER	SPRINGEN	PULAR	ジャンプ
BRAKE	FRENO	FREIN	BREMSE	FREIO	ブレーキ
GAS	GAS	GAZ	GAS	ACELERAR	アクセル
HANDBRAKE	FRENO DE MANO	FREIN À MAIN	HANDBREMSE	FREIO DE MÃO	サイドブレーキ
FLIP	GIRO	FLIP	FLIP	GIRO	フリップ
FIRE	DISPARAR	TIRER	FEUER	ATIRAR	発射
HOLD TO GRAB	MANTÉN PARA AGARRAR	MAINTIENS POUR ATTRAPER	HALTEN ZUM GREIFEN	SEGURE PARA AGARRAR	長押しでつかむ
Hold to grab a hook	Mantén para agarrar un gancho	Maintiens pour attraper un crochet	Halten, um einen Haken zu greifen	Segure para agarrar um gancho	長押しでフックをつかむ
Aim and shoot	Apunta y dispara	Vise et tire	Zielen und schießen	Mire e atire	狙って撃つ
Swipe up to shoot	Desliza hacia arriba para disparar	Glisse vers le haut pour tirer	Nach oben wischen zum Schießen	Deslize para cima para atirar	上にスワイプして撃つ
Click or tap	Haz clic o toca	Clique ou touche	Klicken oder tippen	Clique ou toque	クリックまたはタップ
Press and hold	Mantén pulsado	Appuie longuement	Gedrückt halten	Mantenha pressionado	長押し
Get ready	Prepárate	Prépare-toi	Mach dich bereit	Prepare-se	準備しよう
Perfect	¡Perfecto!	Parfait !	Perfekt!	Perfeito!	パーフェクト！
Good	Bien	Bien	Gut	Bom	グッド
Perfect fling	Lanzamiento perfecto	Lancer parfait	Perfekter Schwung	Arremesso perfeito	パーフェクトフリング
New best!	¡Nuevo récord!	Nouveau record !	Neuer Rekord!	Novo recorde!	新記録！
New best: #%	Nuevo récord: #%	Nouveau record : #%	Neuer Rekord: #%	Novo recorde: #%	新記録: #%
Best	Mejor	Meilleur	Bestwert	Melhor	ベスト
Best run	Mejor carrera	Meilleure course	Beste Runde	Melhor corrida	ベストラン
Score	Puntos	Score	Punkte	Pontos	スコア
score	puntos	score	Punkte	pontos	スコア
Run	Correr	Courir	Los	Correr	ラン
Run again	Correr otra vez	Courir encore	Nochmal laufen	Correr de novo	もう一度走る
Run complete	Carrera completada	Course terminée	Lauf beendet	Corrida completa	ラン完了
Ride again	Montar otra vez	Rouler encore	Nochmal fahren	Andar de novo	もう一度ライド
Wiped out	Eliminado	Éliminé	Ausgeschieden	Eliminado	やられた
Quit	Salir	Quitter	Beenden	Sair	やめる
End run	Terminar carrera	Terminer la course	Lauf beenden	Terminar corrida	ランを終了
Leaderboard	Clasificación	Classement	Bestenliste	Classificação	ランキング
Level #	Nivel #	Niveau #	Level #	Nível #	レベル #
Level: # of #	Nivel: # de #	Niveau : # sur #	Level: # von #	Nível: # de #	レベル: # / #
Round # of #	Ronda # de #	Manche # sur #	Runde # von #	Rodada # de #	ラウンド # / #
Lap #/# · Silverline Park	Vuelta #/# · Silverline Park	Tour #/# · Silverline Park	Runde #/# · Silverline Park	Volta #/# · Silverline Park	ラップ #/# · シルバーラインパーク
Combo # · ♥♥♥	Combo # · ♥♥♥	Combo # · ♥♥♥	Combo # · ♥♥♥	Combo # · ♥♥♥	コンボ # · ♥♥♥
Time of day	Hora del día	Heure de la journée	Tageszeit	Hora do dia	時間帯
Time: Day	Hora: Día	Heure : Jour	Zeit: Tag	Hora: Dia	時間: 昼
Weather	Clima	Météo	Wetter	Clima	天気
Day	Día	Jour	Tag	Dia	昼
Night	Noche	Nuit	Nacht	Noite	夜
All Day	Todo el día	Toute la journée	Ganztägig	Dia todo	終日
Sunset	Atardecer	Coucher de soleil	Sonnenuntergang	Pôr do sol	夕焼け
Midday	Mediodía	Midi	Mittag	Meio-dia	正午
Rain	Lluvia	Pluie	Regen	Chuva	雨
Snow	Nieve	Neige	Schnee	Neve	雪
Fog	Niebla	Brouillard	Nebel	Neblina	霧
Storm	Tormenta	Tempête	Sturm	Tempestade	嵐
Classic	Clásico	Classique	Klassisch	Clássico	クラシック
Clear	Despejado	Dégagé	Klar	Limpo	晴れ
Common	Común	Commun	Gewöhnlich	Comum	コモン
Rainbow	Arcoíris	Arc-en-ciel	Regenbogen	Arco-íris	レインボー
Gold	Oro	Or	Gold	Ouro	ゴールド
Neon	Neón	Néon	Neon	Neon	ネオン
Green	Verde	Vert	Grün	Verde	グリーン
green	verde	vert	grün	verde	緑
Left	Izquierda	Gauche	Links	Esquerda	左
Right	Derecha	Droite	Rechts	Direita	右
Trails	Estelas	Traînées	Spuren	Rastros	トレイル
Using	Usando	Utilisé	Aktiv	Usando	使用中
Wearing	Puesto	Porté	Getragen	Usando	装備中
Skin preview	Vista previa de skin	Aperçu du skin	Skin-Vorschau	Prévia da skin	スキンのプレビュー
Skin's own	Propio de la skin	Propre au skin	Skin-eigene	Próprio da skin	スキン固有
Redeem	Canjear	Utiliser	Einlösen	Resgatar	引き換える
Redeem code	Canjear código	Utiliser un code	Code einlösen	Resgatar código	コードを引き換える
Got a code?	¿Tienes un código?	Tu as un code ?	Du hast einen Code?	Tem um código?	コードをお持ちですか？
Enter	Entrar	Entrer	Eingabe	Entrar	決定
Got it	Entendido	Compris	Verstanden	Entendi	わかった
Open a mystery box	Abre una caja misteriosa	Ouvre une boîte mystère	Öffne eine Überraschungsbox	Abra uma caixa misteriosa	ミステリーボックスを開ける
🎁 Mystery box	🎁 Caja misteriosa	🎁 Boîte mystère	🎁 Überraschungsbox	🎁 Caixa misteriosa	🎁 ミステリーボックス
Complete # missions	Completa # misiones	Termine # missions	Schließe # Missionen ab	Complete # missões	ミッションを#個クリア
Finish a daily challenge	Termina un reto diario	Termine un défi du jour	Schließe eine tägliche Herausforderung ab	Termine um desafio diário	デイリーチャレンジをクリア
Finish your first run	Termina tu primera carrera	Termine ta première course	Beende deinen ersten Lauf	Termine sua primeira corrida	最初のランを完了
Grab # coins in one run	Recoge # monedas en una carrera	Ramasse # pièces en une course	Sammle # Münzen in einem Lauf	Pegue # moedas em uma corrida	1回のランでコインを#枚集める
Have # coins in the bank	Ten # monedas en el banco	Aie # pièces en banque	Habe # Münzen auf der Bank	Tenha # moedas no banco	貯金を#コインにする
Own # skins	Consigue # skins	Possède # skins	Besitze # Skins	Tenha # skins	スキンを#個集める
Reach a x# combo	Consigue un combo x#	Atteins un combo x#	Erreiche eine x#-Kombo	Alcance um combo x#	x#コンボを達成
Run # m in one go	Corre # m de una vez	Cours # m d'une traite	Laufe # m am Stück	Corra # m de uma vez	一度に#m走る
Get # close ones	Consigue # roces	Fais # frôlements	Schaffe # knappe Ausweichmanöver	Faça # rasantes	ギリギリ回避を#回
Get # close ones in one run	Consigue # roces en una carrera	Fais # frôlements en une course	Schaffe # knappe Ausweichmanöver in einem Lauf	Faça # rasantes em uma corrida	1回のランでギリギリ回避を#回
Scare # pigeons	Asusta a # palomas	Fais peur à # pigeons	Verscheuche # Tauben	Assuste # pombos	ハトを#羽驚かせる
Escape the helicopter	Escapa del helicóptero	Échappe à l'hélicoptère	Entkomme dem Hubschrauber	Fuja do helicóptero	ヘリコプターから逃げる
Reach the Industrial Zone	Llega a la Zona Industrial	Atteins la zone industrielle	Erreiche die Industriezone	Chegue à Zona Industrial	工業地帯に到達
Bounce on a red bus	Rebota en un autobús rojo	Rebondis sur un bus rouge	Hüpfe auf einen roten Bus	Quique em um ônibus vermelho	赤いバスでバウンド
Crash in the first # m	Choca en los primeros # m	Écrase-toi dans les # premiers m	Crashe in den ersten # m	Bata nos primeiros # m	最初の#m以内でクラッシュ
Do runs in snow, fog and a storm	Haz carreras con nieve, niebla y tormenta	Fais des courses sous la neige, le brouillard et la tempête	Laufe bei Schnee, Nebel und Sturm	Corra na neve, na neblina e na tempestade	雪・霧・嵐の中でランをする
Next wave in #	Siguiente oleada en #	Prochaine vague dans #	Nächste Welle in #	Próxima onda em #	次のウェーブまで#
Press Start wave	Pulsa para iniciar la oleada	Appuie pour lancer la vague	Welle starten	Toque para iniciar a onda	ウェーブ開始を押す
Quick Drop	Caída rápida	Chute rapide	Schnellabwurf	Queda rápida	クイックドロップ
Game over	Fin del juego	Partie terminée	Spiel vorbei	Fim de jogo	ゲームオーバー
Game Over	Fin del juego	Partie terminée	Spiel vorbei	Fim de jogo	ゲームオーバー
Play	Jugar	Jouer	Spielen	Jogar	プレイ
Play now	Jugar ahora	Jouer maintenant	Jetzt spielen	Jogar agora	今すぐプレイ
New game	Nueva partida	Nouvelle partie	Neues Spiel	Novo jogo	ニューゲーム
Start	Empezar	Démarrer	Start	Começar	スタート
Next	Siguiente	Suivant	Weiter	Próximo	次へ
Continue	Continuar	Continuer	Weiter	Continuar	つづける
Retry	Reintentar	Réessayer	Nochmal	Tentar de novo	リトライ
Reset all progress	Borrar todo el progreso	Réinitialiser toute la progression	Gesamten Fortschritt zurücksetzen	Apagar todo o progresso	すべての進行状況をリセット
Calibrate	Calibrar	Calibrer	Kalibrieren	Calibrar	キャリブレーション
Camera:	Cámara:	Caméra :	Kamera:	Câmera:	カメラ:
Camera: Chase	Cámara: Persecución	Caméra : Poursuite	Kamera: Verfolger	Câmera: Perseguição	カメラ: 追従
Camera: Chase (easier)	Cámara: Persecución (más fácil)	Caméra : Poursuite (plus facile)	Kamera: Verfolger (leichter)	Câmera: Perseguição (mais fácil)	カメラ: 追従 (かんたん)
Camera: Side	Cámara: Lateral	Caméra : De côté	Kamera: Seitlich	Câmera: Lateral	カメラ: 横から
Brake assist	Asistencia de freno	Aide au freinage	Bremsassistent	Assistência de freio	ブレーキアシスト
Brake assist: On	Asistencia de freno: Sí	Aide au freinage : activée	Bremsassistent: An	Assistência de freio: Ligada	ブレーキアシスト: オン
Racing line: On	Línea de carrera: Sí	Trajectoire idéale : activée	Ideallinie: An	Linha de corrida: Ligada	レーシングライン: オン
Height assist: On	Asistencia de altura: Sí	Aide à la hauteur : activée	Höhenhilfe: An	Assistência de altura: Ligada	高度アシスト: オン
Ghost of your best run: On	Fantasma de tu mejor carrera: Sí	Fantôme de ta meilleure course : activé	Geist deines besten Laufs: An	Fantasma da sua melhor corrida: Ligado	ベストランのゴースト: オン
Ghost of your best run: Off	Fantasma de tu mejor carrera: No	Fantôme de ta meilleure course : désactivé	Geist deines besten Laufs: Aus	Fantasma da sua melhor corrida: Desligado	ベストランのゴースト: オフ
Ghost of your best daily run: On	Fantasma de tu mejor carrera diaria: Sí	Fantôme de ta meilleure course du jour : activé	Geist deines besten Tageslaufs: An	Fantasma da sua melhor corrida diária: Ligado	デイリーベストのゴースト: オン
Ghost of your best daily run: Off	Fantasma de tu mejor carrera diaria: No	Fantôme de ta meilleure course du jour : désactivé	Geist deines besten Tageslaufs: Aus	Fantasma da sua melhor corrida diária: Desligado	デイリーベストのゴースト: オフ
Ghost of your best race: On	Fantasma de tu mejor carrera: Sí	Fantôme de ta meilleure course : activé	Geist deines besten Rennens: An	Fantasma da sua melhor corrida: Ligado	ベストレースのゴースト: オン
Ghost of your best race: Off	Fantasma de tu mejor carrera: No	Fantôme de ta meilleure course : désactivé	Geist deines besten Rennens: Aus	Fantasma da sua melhor corrida: Desligado	ベストレースのゴースト: オフ
Ghost of your best dive: On	Fantasma de tu mejor salto: Sí	Fantôme de ton meilleur plongeon : activé	Geist deines besten Sprungs: An	Fantasma do seu melhor salto: Ligado	ベストダイブのゴースト: オン
Ghost of your best dive: Off	Fantasma de tu mejor salto: No	Fantôme de ton meilleur plongeon : désactivé	Geist deines besten Sprungs: Aus	Fantasma do seu melhor salto: Desligado	ベストダイブのゴースト: オフ
Ghost of your best lap: On	Fantasma de tu mejor vuelta: Sí	Fantôme de ton meilleur tour : activé	Geist deiner besten Runde: An	Fantasma da sua melhor volta: Ligado	ベストラップのゴースト: オン
Ghost of your best lap: Off	Fantasma de tu mejor vuelta: No	Fantôme de ton meilleur tour : désactivé	Geist deiner besten Runde: Aus	Fantasma da sua melhor volta: Desligado	ベストラップのゴースト: オフ
Ghost of your best ride: On	Fantasma de tu mejor recorrido: Sí	Fantôme de ta meilleure descente : activé	Geist deiner besten Fahrt: An	Fantasma do seu melhor percurso: Ligado	ベストライドのゴースト: オン
Ghost of your best ride: Off	Fantasma de tu mejor recorrido: No	Fantôme de ta meilleure descente : désactivé	Geist deiner besten Fahrt: Aus	Fantasma do seu melhor percurso: Desligado	ベストライドのゴースト: オフ
Ghost of your best stage: On	Fantasma de tu mejor etapa: Sí	Fantôme de ta meilleure étape : activé	Geist deiner besten Etappe: An	Fantasma da sua melhor etapa: Ligado	ベストステージのゴースト: オン
Ghost of your best stage: Off	Fantasma de tu mejor etapa: No	Fantôme de ta meilleure étape : désactivé	Geist deiner besten Etappe: Aus	Fantasma da sua melhor etapa: Desligado	ベストステージのゴースト: オフ
Login	Iniciar sesión	Connexion	Anmelden	Entrar	ログイン
👤 Login	👤 Iniciar sesión	👤 Connexion	👤 Anmelden	👤 Entrar	👤 ログイン
Back to Ezer	Volver a Ezer	Retour à Ezer	Zurück zu Ezer	Voltar ao Ezer	Ezerに戻る
Blog	Blog	Blog	Blog	Blog	ブログ
new	nuevo	nouveau	neu	novo	新着
Leaderboards	Clasificaciones	Classements	Bestenlisten	Classificações	ランキング
🏆 Leaderboards	🏆 Clasificaciones	🏆 Classements	🏆 Bestenlisten	🏆 Classificações	🏆 ランキング
🛒 Shop	🛒 Tienda	🛒 Boutique	🛒 Shop	🛒 Loja	🛒 ショップ
📊 Dashboard	📊 Panel	📊 Tableau de bord	📊 Dashboard	📊 Painel	📊 ダッシュボード
THE ARCADE	EL ARCADE	L'ARCADE	DAS ARCADE	O ARCADE	アーケード
Every game, one wallet. Coins you win in any game spend in every shop.	Todos los juegos, una cartera. Las monedas que ganes en cualquier juego se gastan en todas las tiendas.	Tous les jeux, un seul porte-monnaie. Les pièces gagnées dans un jeu se dépensent dans toutes les boutiques.	Alle Spiele, eine Geldbörse. Münzen aus jedem Spiel kannst du in jedem Shop ausgeben.	Todos os jogos, uma carteira. As moedas que você ganha em qualquer jogo valem em todas as lojas.	すべてのゲームで1つのお財布。どのゲームで稼いだコインも、すべてのショップで使えます。
shared coins	monedas compartidas	pièces partagées	gemeinsame Münzen	moedas compartilhadas	共有コイン
Game of the day	Juego del día	Jeu du jour	Spiel des Tages	Jogo do dia	今日のゲーム
Game of the Day	Juego del día	Jeu du jour	Spiel des Tages	Jogo do dia	今日のゲーム
GAME OF THE DAY	JUEGO DEL DÍA	JEU DU JOUR	SPIEL DES TAGES	JOGO DO DIA	今日のゲーム
▶ Play now	▶ Jugar ahora	▶ Jouer maintenant	▶ Jetzt spielen	▶ Jogar agora	▶ 今すぐプレイ
🎲 Surprise me	🎲 Sorpréndeme	🎲 Surprends-moi	🎲 Überrasch mich	🎲 Surpreenda-me	🎲 おまかせ
All	Todos	Tous	Alle	Todos	すべて
Racing	Carreras	Course	Rennen	Corridas	レース
Sports	Deportes	Sports	Sport	Esportes	スポーツ
Action	Acción	Action	Action	Ação	アクション
Puzzle	Puzles	Puzzle	Rätsel	Quebra-cabeças	パズル
Strategy	Estrategia	Stratégie	Strategie	Estratégia	ストラテジー
Skill	Habilidad	Adresse	Geschick	Habilidade	スキル
Your avatar	Tu avatar	Ton avatar	Dein Avatar	Seu avatar	あなたのアバター
Newcomer	Novato	Nouveau	Neuling	Novato	ニューカマー
🛒 Customize in the shop	🛒 Personalizar en la tienda	🛒 Personnaliser dans la boutique	🛒 Im Shop anpassen	🛒 Personalizar na loja	🛒 ショップでカスタマイズ
Signed in as	Sesión iniciada como	Connecté en tant que	Angemeldet als	Conectado como	ログイン中:
· every game unlocked	· todos los juegos desbloqueados	· tous les jeux débloqués	· alle Spiele freigeschaltet	· todos os jogos liberados	· すべてのゲームが解放済み
Play a game while signed in to start a streak	Juega mientras tengas la sesión iniciada para empezar una racha	Joue en étant connecté pour lancer une série	Spiele angemeldet, um eine Serie zu starten	Jogue conectado para começar uma sequência	ログインして遊ぶと連続記録が始まります
🏆 Weekly tournament	🏆 Torneo semanal	🏆 Tournoi hebdomadaire	🏆 Wochenturnier	🏆 Torneio semanal	🏆 ウィークリートーナメント
Play it	Jugarlo	Y jouer	Spielen	Jogar	プレイする
Full board	Clasificación completa	Classement complet	Ganze Liste	Classificação completa	全ランキング
Party	Grupo	Groupe	Gruppe	Grupo	パーティー
Play with friends: up to 6 in a party. A Max leader can have 6, Premium 4, Free 2.	Juega con amigos: hasta 6 en un grupo. Un líder Max puede tener 6, Premium 4, Free 2.	Joue avec des amis : jusqu'à 6 dans un groupe. Un chef Max peut en avoir 6, Premium 4, Free 2.	Spiele mit Freunden: bis zu 6 in einer Gruppe. Ein Max-Anführer darf 6, Premium 4, Free 2.	Jogue com amigos: até 6 em um grupo. Um líder Max pode ter 6, Premium 4, Free 2.	友達と遊ぼう: パーティーは最大6人。MaxのリーダーのパーティーはMax6人、Premium4人、Free2人まで。
Create a party	Crear un grupo	Créer un groupe	Gruppe erstellen	Criar um grupo	パーティーを作る
Continue playing	Seguir jugando	Reprendre	Weiterspielen	Continuar jogando	続きから遊ぶ
View achievements	Ver logros	Voir les succès	Erfolge ansehen	Ver conquistas	実績を見る
🎲 Daily Mix #/#	🎲 Mezcla diaria #/#	🎲 Mix du jour #/#	🎲 Tagesmix #/#	🎲 Mix diário #/#	🎲 デイリーミックス #/#
❄️ Winter Season · Level #	❄️ Temporada de invierno · Nivel #	❄️ Saison d'hiver · Niveau #	❄️ Wintersaison · Level #	❄️ Temporada de inverno · Nível #	❄️ ウィンターシーズン · レベル #
🏆 # of # achievements · 🔥 #-day Daily-run streak	🏆 # de # logros · 🔥 racha de # días en la carrera diaria	🏆 # succès sur # · 🔥 série de # jours de course du jour	🏆 # von # Erfolgen · 🔥 #-Tage-Serie im Tageslauf	🏆 # de # conquistas · 🔥 sequência de # dias na corrida diária	🏆 実績 # / # · 🔥 デイリーラン #日連続
Season	Temporada	Saison	Saison	Temporada	シーズン
⚙️ Settings	⚙️ Ajustes	⚙️ Réglages	⚙️ Einstellungen	⚙️ Configurações	⚙️ 設定
🔒 Premium	🔒 Premium	🔒 Premium	🔒 Premium	🔒 Premium	🔒 プレミアム
Best score	Mejor puntuación	Meilleur score	Bestpunktzahl	Melhor pontuação	ベストスコア
Not played yet	Aún no jugado	Pas encore joué	Noch nicht gespielt	Ainda não jogado	未プレイ
Skins owned	Skins obtenidas	Skins possédés	Skins im Besitz	Skins obtidas	所持スキン
Split screen · 2 players	Pantalla dividida · 2 jugadores	Écran partagé · 2 joueurs	Splitscreen · 2 Spieler	Tela dividida · 2 jogadores	画面分割 · 2人プレイ
Best daily	Mejor diario	Meilleur du jour	Bester Tageswert	Melhor diário	デイリーベスト
Maybe later	Quizá más tarde	Peut-être plus tard	Vielleicht später	Talvez depois	あとで
Search for games...	Buscar juegos...	Rechercher des jeux...	Spiele suchen...	Buscar jogos...	ゲームを検索...
Search for games	Buscar juegos	Rechercher des jeux	Spiele suchen	Buscar jogos	ゲームを検索
Search games	Buscar juegos	Rechercher des jeux	Spiele suchen	Buscar jogos	ゲームを検索
Your Ezer account	Tu cuenta de Ezer	Ton compte Ezer	Dein Ezer-Konto	Sua conta Ezer	あなたのEzerアカウント
Blog: what’s new in the Arcade	Blog: novedades del Arcade	Blog : les nouveautés de l'Arcade	Blog: Neues im Arcade	Blog: novidades do Arcade	ブログ: アーケードの最新情報
Leaderboards: the best scores from everyone	Clasificaciones: las mejores puntuaciones de todos	Classements : les meilleurs scores de tous	Bestenlisten: die besten Punkte von allen	Classificações: as melhores pontuações de todos	ランキング: みんなのベストスコア
Item shop: spend your coins	Tienda de objetos: gasta tus monedas	Boutique : dépense tes pièces	Item-Shop: gib deine Münzen aus	Loja de itens: gaste suas moedas	アイテムショップ: コインを使おう
Admin dashboard	Panel de administración	Tableau de bord admin	Admin-Dashboard	Painel de administração	管理ダッシュボード
Background colour	Color de fondo	Couleur de fond	Hintergrundfarbe	Cor de fundo	背景色
Pick a colour for the Arcade background. It is saved on this device.	Elige un color para el fondo del Arcade. Se guarda en este dispositivo.	Choisis une couleur pour le fond de l'Arcade. Elle est enregistrée sur cet appareil.	Wähle eine Farbe für den Arcade-Hintergrund. Sie wird auf diesem Gerät gespeichert.	Escolha uma cor para o fundo do Arcade. Ela fica salva neste dispositivo.	アーケードの背景色を選びます。この端末に保存されます。
Indigo	Índigo	Indigo	Indigo	Índigo	インディゴ
Ocean	Océano	Océan	Ozean	Oceano	オーシャン
Emerald	Esmeralda	Émeraude	Smaragd	Esmeralda	エメラルド
Rose	Rosa	Rose	Rosé	Rosa	ローズ
Violet	Violeta	Violet	Violett	Violeta	バイオレット
Crimson	Carmesí	Carmin	Purpur	Carmesim	クリムゾン
Lime	Lima	Citron vert	Limette	Limão	ライム
Custom	Personalizado	Personnalisé	Eigene	Personalizado	カスタム
🌈 Cycle	🌈 Ciclo	🌈 Cycle	🌈 Wechseln	🌈 Ciclo	🌈 自動で変化
Reset	Restablecer	Réinitialiser	Zurücksetzen	Redefinir	リセット
Change the background colour	Cambiar el color de fondo	Changer la couleur de fond	Hintergrundfarbe ändern	Mudar a cor de fundo	背景色を変える
Pick any colour	Elige cualquier color	Choisis n'importe quelle couleur	Beliebige Farbe wählen	Escolha qualquer cor	好きな色を選ぶ
Progress lives in this browser only. The shared wallet works when the games are opened from the same site or folder as this page.	El progreso solo se guarda en este navegador. La cartera compartida funciona cuando los juegos se abren desde el mismo sitio o carpeta que esta página.	La progression reste uniquement dans ce navigateur. Le porte-monnaie partagé fonctionne quand les jeux sont ouverts depuis le même site ou dossier que cette page.	Der Fortschritt bleibt nur in diesem Browser. Die gemeinsame Geldbörse funktioniert, wenn die Spiele von derselben Seite oder demselben Ordner wie diese Seite geöffnet werden.	O progresso fica apenas neste navegador. A carteira compartilhada funciona quando os jogos são abertos do mesmo site ou pasta desta página.	進行状況はこのブラウザにのみ保存されます。共有ウォレットは、このページと同じサイトまたはフォルダからゲームを開いた場合に機能します。
Run the rooftops of London after dark.	Corre por los tejados de Londres al caer la noche.	Cours sur les toits de Londres après la tombée de la nuit.	Renn nachts über die Dächer Londons.	Corra pelos telhados de Londres depois de escurecer.	夜のロンドンの屋根の上を駆け抜けよう。
Endless freeski park. Corks, rails, a yeti.	Parque de freeski sin fin. Corks, barandillas y un yeti.	Snowpark freeski sans fin. Corks, rails et un yéti.	Endloser Freeski-Park. Corks, Rails und ein Yeti.	Parque de freeski sem fim. Corks, corrimãos e um iéti.	エンドレスのフリースキーパーク。コーク、レール、そしてイエティ。
Endless freeski park. Kickers, cocks, rails, combos. And a Yeti.	Parque de freeski sin fin. Rampas, saltos, barandillas, combos. Y un yeti.	Snowpark freeski sans fin. Tremplins, sauts, rails, combos. Et un yéti.	Endloser Freeski-Park. Kicker, Sprünge, Rails, Kombos. Und ein Yeti.	Parque de freeski sem fim. Rampas, saltos, corrimãos, combos. E um iéti.	エンドレスのフリースキーパーク。キッカー、ジャンプ、レール、コンボ。そしてイエティ。
Fly as close to the mountain as you dare.	Vuela tan cerca de la montaña como te atrevas.	Vole aussi près de la montagne que tu l'oses.	Flieg so nah am Berg, wie du dich traust.	Voe o mais perto da montanha que se atrever.	勇気のある限り山に近づいて飛べ。
Jump off the summit. Fly as close to the mountain as you dare.	Salta desde la cima. Vuela tan cerca de la montaña como te atrevas.	Saute du sommet. Vole aussi près de la montagne que tu l'oses.	Spring vom Gipfel. Flieg so nah am Berg, wie du dich traust.	Salte do cume. Voe o mais perto da montanha que se atrever.	山頂から飛び降りて、勇気のある限り山に近づいて飛べ。
Crane-hook swinging across London building sites.	Balanceos con ganchos de grúa por obras de Londres.	Balancements au crochet de grue sur les chantiers de Londres.	Mit dem Kranhaken über Londoner Baustellen schwingen.	Balançando em ganchos de guindaste pelas obras de Londres.	ロンドンの建設現場をクレーンのフックで飛び移ろう。
Fling yourself across London’s building sites by crane hook.	Lánzate por las obras de Londres con un gancho de grúa.	Lance-toi à travers les chantiers de Londres au crochet de grue.	Schleudere dich per Kranhaken über Londons Baustellen.	Lance-se pelas obras de Londres usando um gancho de guindaste.	クレーンのフックでロンドンの建設現場を飛び回ろう。
Race the peel, launch the lip, get tubed.	Corre con la ola, salta el labio, entra en el tubo.	Cours devant la vague, décolle de la lèvre, fais-toi tuber.	Reite die Welle, spring von der Lippe, surf durch die Röhre.	Corra com a onda, salte do lábio, entre no tubo.	波に乗り、リップから飛び出し、チューブに入ろう。
Race the peel, launch off the lip, and get tubed.	Corre con la ola, salta desde el labio y entra en el tubo.	Cours devant la vague, décolle de la lèvre et fais-toi tuber.	Reite die Welle, spring von der Lippe ab und surf durch die Röhre.	Corra com a onda, salte do lábio e entre no tubo.	波に乗り、リップから飛び出して、チューブに入ろう。
Street skating. Flip it, grind it, link it.	Skate callejero. Gira, desliza y enlaza.	Skate de rue. Flippe, grinde, enchaîne.	Street-Skating. Flip, Grind, verbinde.	Skate de rua. Gire, deslize, encadeie.	ストリートスケート。フリップ、グラインド、つなげろ。
Street skating. Flip it, grind it, link it, don’t eat the stairs.	Skate callejero. Gira, desliza, enlaza y no te comas las escaleras.	Skate de rue. Flippe, grinde, enchaîne, ne mange pas les escaliers.	Street-Skating. Flip, Grind, verbinde und küss nicht die Treppe.	Skate de rua. Gire, deslize, encadeie e não coma as escadas.	ストリートスケート。フリップ、グラインド、つなげて、階段には突っ込むな。
Nine new holes every day.	Nueve hoyos nuevos cada día.	Neuf nouveaux trous chaque jour.	Jeden Tag neun neue Löcher.	Nove buracos novos todo dia.	毎日新しい9ホール。
Nine new holes every day. Windmills, water, and your mate’s rubbish putting.	Nueve hoyos nuevos cada día. Molinos, agua y el pésimo putt de tu colega.	Neuf nouveaux trous chaque jour. Moulins, eau et les putts nuls de ton pote.	Jeden Tag neun neue Löcher. Windmühlen, Wasser und das miese Putten deines Kumpels.	Nove buracos novos todo dia. Moinhos, água e o putt péssimo do seu amigo.	毎日新しい9ホール。風車、水、そして友達のヘタなパット。
Pull the job. Lose the heat. Do it again.	Haz el trabajo. Despista a la poli. Repite.	Fais le coup. Sème la police. Recommence.	Zieh den Job durch. Schüttle die Polizei ab. Und nochmal.	Faça o serviço. Despiste a polícia. Faça de novo.	仕事をやり遂げ、追っ手を振り切り、また繰り返せ。
Open-wheel racing: downforce, DRS, lights out and away you go.	Carreras de monoplazas: carga aerodinámica, DRS, se apagan las luces y a correr.	Course en monoplace : appui aérodynamique, DRS, extinction des feux et c'est parti.	Formelrennen: Abtrieb, DRS, Lichter aus und los geht's.	Corridas de monopostos: pressão aerodinâmica, DRS, luzes apagadas e vamos.	オープンホイールレース: ダウンフォース、DRS、ライトが消えたらスタート。
Ski jumping under the floodlights. Time it, hold it, land it.	Salto de esquí bajo los focos. Calcula el momento, mantén y aterriza.	Saut à ski sous les projecteurs. Chronomètre, tiens, atterris.	Skispringen unter Flutlicht. Timing, halten, landen.	Salto de esqui sob os refletores. Acerte o tempo, segure e aterrisse.	ナイター照明の下のスキージャンプ。タイミング、キープ、着地。
Train your aim: flick, track and clear the grid.	Entrena tu puntería: flick, seguimiento y despeja la cuadrícula.	Entraîne ta visée : flick, suivi et grille à nettoyer.	Trainiere dein Zielen: Flick, Tracking und das Raster leeren.	Treine sua mira: flick, rastreio e limpe a grade.	エイムを鍛えよう: フリック、トラッキング、グリッドを全部クリア。
Tuck, spin, open. Hit the water like a knife.	Encoge, gira, abre. Entra en el agua como un cuchillo.	Carpé, vrille, ouverture. Entre dans l'eau comme un couteau.	Hocke, Drehung, öffnen. Tauch wie ein Messer ein.	Grupe, gire, abra. Entre na água como uma faca.	丸めて、回って、開いて。ナイフのように水に入ろう。
Beat the shot clock. Every make moves you back and speeds it up.	Gana al reloj de tiro. Cada canasta te aleja y lo acelera.	Bats la limite de tir. Chaque panier te recule et accélère le chrono.	Schlag die Wurfuhr. Jeder Treffer schiebt dich zurück und macht sie schneller.	Vença o relógio de posse. Cada cesta afasta você e acelera o tempo.	ショットクロックに勝て。決めるたびに後ろに下がり、時間が速くなる。
Feel for the gate. Beat the clock. Trip nothing.	Siente la cerradura. Gana al reloj. No actives nada.	Sens la serrure. Bats la montre. Ne déclenche rien.	Fühl das Schloss. Schlag die Uhr. Löse nichts aus.	Sinta a fechadura. Vença o relógio. Não dispare nada.	鍵を感じ取れ。時間に勝て。何にも触れるな。
Cook it, serve it, burn nothing.	Cocínalo, sírvelo, no quemes nada.	Cuisine, sers, ne brûle rien.	Koch es, serviere es, verbrenn nichts.	Cozinhe, sirva, não queime nada.	作って、出して、焦がすな。
Ride the street. Land every paper on a porch.	Recorre la calle. Deja cada periódico en un porche.	Roule dans la rue. Dépose chaque journal sur un perron.	Fahr die Straße entlang. Lande jede Zeitung auf einer Veranda.	Percorra a rua. Jogue cada jornal em uma varanda.	通りを走り抜け、新聞を全部玄関先に届けよう。
Read the range, read the wind, hit the disc.	Calcula la distancia, lee el viento, acierta el disco.	Évalue la distance, lis le vent, touche le disque.	Lies die Entfernung, lies den Wind, triff die Scheibe.	Leia a distância, leia o vento, acerte o disco.	距離を読み、風を読み、的を撃て。
Slip past the torches. Take everything. Walk out.	Esquiva las antorchas. Llévatelo todo. Sal caminando.	Glisse devant les torches. Prends tout. Sors tranquillement.	Schlüpf an den Fackeln vorbei. Nimm alles mit. Spazier hinaus.	Passe pelas tochas. Leve tudo. Saia andando.	松明をかわし、すべて盗んで、堂々と出ていけ。
Curl it over the wall and into the top corner.	Cúrvalo sobre la barrera y al ángulo.	Enroule-la par-dessus le mur dans la lucarne.	Zirkel ihn über die Mauer in den Winkel.	Cure por cima da barreira e no ângulo.	壁を越えてゴール上隅へカーブをかけろ。
Pub darts done properly. 501, double out.	Dardos de pub como Dios manda. 501, doble para cerrar.	Fléchettes de pub comme il se doit. 501, double out.	Pub-Darts, wie es sich gehört. 501, Double Out.	Dardos de pub como se deve. 501, double out.	本格パブダーツ。501、ダブルアウト。
Pub darts done properly. # double out.	Dardos de pub como Dios manda. #, doble para cerrar.	Fléchettes de pub comme il se doit. #, double out.	Pub-Darts, wie es sich gehört. #, Double Out.	Dardos de pub como se deve. #, double out.	本格パブダーツ。#、ダブルアウト。
8-ball pool with real cue-ball control.	Billar a 8 bolas con control real de la bola blanca.	Billard à 8 boules avec un vrai contrôle de la blanche.	8-Ball-Billard mit echter Kontrolle über die weiße Kugel.	Sinuca de 8 bolas com controle real da bola branca.	本物のキューボール操作が味わえる8ボールビリヤード。
Skid through the oil, hook on the dry, and take all ten.	Derrapa por el aceite, curva en la zona seca y derriba los diez.	Glisse dans l'huile, accroche sur le sec et fais tomber les dix.	Rutsch durch das Öl, hake auf dem Trockenen ein und räum alle zehn ab.	Deslize no óleo, faça a curva no seco e derrube os dez.	オイルを滑り、乾いた所でフックして、10本すべて倒せ。
Nothing but net. Then do it again from further out.	Solo red. Y repítelo desde más lejos.	Que du filet. Puis recommence de plus loin.	Nur Netz. Dann nochmal aus größerer Entfernung.	Só cesta. Depois faça de novo de mais longe.	リングに触れず決めろ。そしてもっと遠くからもう一度。
Gravel stages, handbrake turns and long, smoky drifts.	Tramos de grava, giros con freno de mano y largos derrapes con humo.	Spéciales sur gravier, virages au frein à main et longs drifts fumants.	Schotteretappen, Handbremsenwenden und lange, rauchende Drifts.	Etapas de cascalho, curvas com freio de mão e longos drifts com fumaça.	グラベルステージ、サイドブレーキターン、長く煙を上げるドリフト。
Downhill singletrack. Pump it, jump it, whip it, don’t case it.	Senderos cuesta abajo. Pumpea, salta, haz whips y no te quedes corto.	Single descendant. Pompe, saute, whippe, ne rate pas ta réception.	Downhill-Singletrail. Pumpen, springen, whippen, nicht aufsetzen.	Trilha de descida. Bombeie, salte, faça whip e não caia curto.	ダウンヒルのシングルトラック。ポンプして、ジャンプして、ウィップして、着地を失敗するな。
Trials riding: balance, grip and nerve.	Trial: equilibrio, agarre y sangre fría.	Trial : équilibre, adhérence et sang-froid.	Trial: Balance, Grip und Nerven.	Trial: equilíbrio, aderência e sangue frio.	トライアル走行: バランス、グリップ、度胸。
FPV drone racing through a warehouse of neon gates.	Carreras de drones FPV por un almacén de puertas de neón.	Course de drones FPV dans un entrepôt de portes néon.	FPV-Drohnenrennen durch eine Lagerhalle voller Neontore.	Corrida de drones FPV por um galpão de portais de neon.	ネオンのゲートが並ぶ倉庫を飛ぶFPVドローンレース。
Cast, wait, strike, and win the fight.	Lanza, espera, pica y gana la pelea.	Lance, attends, ferre et gagne le combat.	Auswerfen, warten, anschlagen und den Drill gewinnen.	Lance, espere, fisgue e vença a briga.	キャスト、待ち、アワセて、ファイトに勝て。
One tap to jump. Ride the beat, dodge the spikes.	Un toque para saltar. Sigue el ritmo y esquiva los pinchos.	Une touche pour sauter. Suis le rythme, évite les piques.	Ein Tipp zum Springen. Reite den Beat, weiche den Stacheln aus.	Um toque para pular. Siga a batida e desvie dos espinhos.	ワンタップでジャンプ。ビートに乗ってトゲをよけろ。
Real chess against the computer, or a friend on the same screen.	Ajedrez de verdad contra el ordenador o un amigo en la misma pantalla.	De vrais échecs contre l'ordinateur ou un ami sur le même écran.	Echtes Schach gegen den Computer oder einen Freund am selben Bildschirm.	Xadrez de verdade contra o computador ou um amigo na mesma tela.	コンピューターや同じ画面の友達と本格チェス。
Answer trivia to dive deeper in your submarine.	Responde preguntas para sumergirte más en tu submarino.	Réponds aux questions pour plonger plus profond dans ton sous-marin.	Beantworte Quizfragen, um mit deinem U-Boot tiefer zu tauchen.	Responda perguntas para mergulhar mais fundo no seu submarino.	クイズに答えて潜水艦でもっと深く潜ろう。
Pick a spot, press the button, watch the dominoes fall.	Elige un sitio, pulsa el botón y mira caer las fichas de dominó.	Choisis un endroit, appuie sur le bouton, regarde tomber les dominos.	Wähl eine Stelle, drück den Knopf und sieh die Dominosteine fallen.	Escolha um lugar, aperte o botão e veja as peças de dominó caírem.	場所を選んでボタンを押し、ドミノが倒れるのを見よう。
The full battle royale, now in 3D.	El battle royale completo, ahora en 3D.	Le battle royale complet, maintenant en 3D.	Die volle Battle Royale, jetzt in 3D.	O battle royale completo, agora em 3D.	本格バトルロイヤルが3Dで登場。
Build towers, stop the horde, upgrade between runs.	Construye torres, detén a la horda y mejora entre partidas.	Construis des tours, arrête la horde, améliore entre les parties.	Baue Türme, stopp die Horde und rüste zwischen den Läufen auf.	Construa torres, pare a horda e melhore entre as partidas.	タワーを建て、大群を止め、ラン間に強化しよう。
Drop in as a squad: your party fights together.	Salta en escuadrón: tu grupo lucha unido.	Saute en escouade : ton groupe combat ensemble.	Spring im Squad ab: deine Gruppe kämpft zusammen.	Salte em esquadrão: seu grupo luta junto.	スクワッドで降下: パーティーで一緒に戦おう。
Wave after wave of zombies. Pick perks. Hold the line.	Oleada tras oleada de zombis. Elige ventajas. Aguanta la línea.	Vague après vague de zombies. Choisis des bonus. Tiens la ligne.	Welle um Welle Zombies. Wähl Perks. Halte die Linie.	Onda após onda de zumbis. Escolha vantagens. Segure a linha.	ゾンビの波が次々に。パークを選び、持ちこたえろ。
Drift round the corners, boost off the pads, beat five rivals.	Derrapa en las curvas, acelera con los potenciadores y vence a cinco rivales.	Dérape dans les virages, booste sur les pads, bats cinq rivaux.	Drifte durch die Kurven, boost von den Pads und schlag fünf Rivalen.	Derrape nas curvas, acelere nos boosts e vença cinco rivais.	コーナーをドリフトし、ブーストパッドで加速し、ライバル5人に勝て。
Jump to the beat of a track made just for you.	Salta al ritmo de una pista hecha solo para ti.	Saute au rythme d'une musique faite rien que pour toi.	Spring im Takt eines Tracks, der nur für dich gemacht ist.	Pule no ritmo de uma faixa feita só para você.	あなただけのために作られた曲のビートに合わせてジャンプ。
Guess the five-letter word in six tries.	Adivina la palabra de cinco letras en seis intentos.	Devine le mot de cinq lettres en six essais.	Errate das fünfbuchstabige Wort in sechs Versuchen.	Adivinhe a palavra de cinco letras em seis tentativas.	6回以内に5文字の単語を当てよう。
Slide the tiles into order, in the fewest moves.	Desliza las fichas en orden con el menor número de movimientos.	Fais glisser les tuiles dans l'ordre, en un minimum de coups.	Schiebe die Kacheln in die richtige Reihenfolge, mit möglichst wenigen Zügen.	Deslize as peças na ordem, com o mínimo de movimentos.	できるだけ少ない手数でタイルを順番に並べよう。
Chain grabs without touching a roof to build your combo. On a rooftop you run, and a tap jumps.	Encadena agarres sin tocar un tejado para crear tu combo. En un tejado corres, y un toque salta.	Enchaîne les prises sans toucher un toit pour construire ton combo. Sur un toit, tu cours, et un appui fait sauter.	Verkette Griffe, ohne ein Dach zu berühren, um deine Kombo aufzubauen. Auf einem Dach läufst du, ein Tipp springt.	Encadeie agarres sem tocar um telhado para montar seu combo. No telhado você corre, e um toque pula.	屋根に触れずにつかみをつなげてコンボを作ろう。屋根の上では走り、タップでジャンプ。
Missions are done in a single run. Finish one and a new one appears.	Las misiones se hacen en una sola partida. Termina una y aparece otra.	Les missions se font en une seule partie. Termine-en une et une nouvelle apparaît.	Missionen schaffst du in einem einzigen Lauf. Schließ eine ab, und eine neue erscheint.	As missões são feitas em uma única partida. Termine uma e aparece outra.	ミッションは1回のプレイ内で達成します。1つクリアすると新しいものが出ます。
Checkout Challenge	Reto de caja	Défi caisse	Checkout-Challenge	Desafio de fechamento	チェックアウトチャレンジ
Chill	Relajado	Détente	Entspannt	Tranquilo	のんびり
Circuit: Silverline Park	Circuito: Silverline Park	Circuit : Silverline Park	Strecke: Silverline Park	Circuito: Silverline Park	サーキット: シルバーラインパーク
Crossbar Challenge	Reto del larguero	Défi de la barre transversale	Latten-Challenge	Desafio do travessão	クロスバーチャレンジ
Daily #	Diario #	Quotidien #	Täglich #	Diário #	デイリー #
Daily Nine	Nueve diarios	Les neuf du jour	Tägliche Neun	Nove diários	デイリー9
Daily Six	Seis diarios	Les six du jour	Tägliche Sechs	Seis diários	デイリー6
Daily Ten	Diez diarios	Les dix du jour	Tägliche Zehn	Dez diários	デイリー10
Daily Trio	Trío diario	Trio du jour	Tägliches Trio	Trio diário	デイリートリオ
Dive	Salto	Plongeon	Sprung	Salto	ダイブ
Drag to move the camera · scroll or − + to zoom	Arrastra para mover la cámara · rueda o − + para el zoom	Glisse pour bouger la caméra · molette ou − + pour zoomer	Ziehen, um die Kamera zu bewegen · Scrollen oder − + zum Zoomen	Arraste para mover a câmera · role ou − + para zoom	ドラッグでカメラ移動 · スクロールまたは − + でズーム
Drift Attack	Ataque de derrape	Attaque de drift	Drift-Angriff	Ataque de drift	ドリフトアタック
Drift points	Puntos de derrape	Points de drift	Drift-Punkte	Pontos de drift	ドリフトポイント
Drop height	Altura de salto	Hauteur de chute	Absprunghöhe	Altura da queda	落下高度
Drop height: # m	Altura de salto: # m	Hauteur de chute : # m	Absprunghöhe: # m	Altura da queda: # m	落下高度: # m
Endless waves, a perk after every second wave	Oleadas sin fin, una ventaja cada dos oleadas	Vagues sans fin, un bonus toutes les deux vagues	Endlose Wellen, alle zwei Wellen ein Perk	Ondas sem fim, uma vantagem a cada duas ondas	エンドレスウェーブ、2ウェーブごとにパーク
Esc or P	Esc o P	Échap ou P	Esc oder P	Esc ou P	Escキー または P
Faults	Faltas	Fautes	Fehler	Faltas	フォールト
Flick	Flick	Flick	Flick	Flick	フリック
Flip	Giro	Flip	Flip	Giro	フリップ
Fly	Volar	Voler	Fliegen	Voar	飛ぶ
Follow the green arrow to the job.	Sigue la flecha verde hasta el trabajo.	Suis la flèche verte jusqu'à la mission.	Folge dem grünen Pfeil zum Job.	Siga a seta verde até o trabalho.	緑の矢印に従って仕事の場所へ。
Free Fire	Fuego libre	Tir libre	Freies Feuer	Fogo livre	フリーファイア
Frenzy	Frenesí	Frénésie	Rausch	Frenesi	フレンジー
Gear	Marcha	Vitesse	Gang	Marcha	ギア
Grab	Agarrar	Attraper	Greifen	Agarrar	つかむ
GRAB	AGARRAR	ATTRAPER	GREIFEN	AGARRAR	つかむ
Grand Circuit	Gran circuito	Grand circuit	Großer Zirkel	Grande circuito	グランドサーキット
Grand Prix	Gran Premio	Grand Prix	Großer Preis	Grande Prêmio	グランプリ
Grinds	Deslizamientos	Grinds	Grinds	Grinds	グラインド
Hearts	Corazones	Cœurs	Herzen	Corações	ハート
Heist	Atraco	Braquage	Raubzug	Assalto	強盗
Hold	Mantener	Maintenir	Halten	Segurar	キープ
Hold the line	Aguanta la línea	Tiens la ligne	Halte die Linie	Segure a linha	持ちこたえろ
Horde	Horda	Horde	Horde	Horda	大群
Landings.	Aterrizajes.	Atterrissages.	Landungen.	Aterrissagens.	着地。
Listen	Escucha	Écoute	Hör zu	Ouça	聞く
Manual	Manual	Manual	Manual	Manual	マニュアル
MUTE	SILENCIO	MUET	STUMM	MUDO	ミュート
Match vs CPU	Partida contra CPU	Match contre l'IA	Match gegen CPU	Partida contra CPU	CPU対戦
Match: best of #	Partida: al mejor de #	Match : au meilleur de #	Match: Best of #	Partida: melhor de #	マッチ: #本先取
Move the mouse	Mueve el ratón	Bouge la souris	Maus bewegen	Mova o mouse	マウスを動かす
New:	Nuevo:	Nouveau :	Neu:	Novo:	新規:
Off-piste.	Fuera de pista.	Hors-piste.	Abseits der Piste.	Fora de pista.	オフピステ。
Opponent: Regular	Rival: Normal	Adversaire : Normal	Gegner: Normal	Oponente: Regular	相手: 普通
Pause. M mutes sound.	Pausa. M silencia el sonido.	Pause. M coupe le son.	Pause. M schaltet den Ton stumm.	Pausa. M silencia o som.	一時停止。Mでミュート。
Play as: White	Jugar con: Blancas	Jouer avec : Blancs	Spielen als: Weiß	Jogar com: Brancas	白で遊ぶ
Play as: Black	Jugar con: Negras	Jouer avec : Noirs	Spielen als: Schwarz	Jogar com: Pretas	黒で遊ぶ
Player #'s turn	Turno del jugador #	Tour du joueur #	Spieler # ist dran	Vez do jogador #	プレイヤー#の番
Power	Potencia	Puissance	Kraft	Potência	パワー
Power-ups	Potenciadores	Bonus	Power-ups	Power-ups	パワーアップ
Question #	Pregunta #	Question #	Frage #	Pergunta #	問題 #
REPLAY	REPETICIÓN	REPLAY	WIEDERHOLUNG	REPETIÇÃO	リプレイ
Replay	Repetición	Replay	Wiederholung	Replay	リプレイ
SHOOT	DISPARA	TIRE	SCHIESSEN	ATIRE	シュート
Shoot	Disparar	Tirer	Schießen	Atirar	撃つ
Skin shop	Tienda de skins	Boutique de skins	Skin-Shop	Loja de skins	スキンショップ
Skip	Saltar	Passer	Überspringen	Pular	スキップ
Slide	Deslizar	Glisser	Rutschen	Deslizar	スライド
Smash	Golpe	Smash	Smash	Smash	スマッシュ
Sound on	Sonido activado	Son activé	Ton an	Som ligado	サウンドオン
Speed:	Velocidad:	Vitesse :	Tempo:	Velocidade:	スピード:
Sprint	Sprint	Sprint	Sprint	Sprint	スプリント
Steer	Girar	Diriger	Lenken	Virar	ステアリング
Streak	Racha	Série	Serie	Sequência	連続
Sudden Death	Muerte súbita	Mort subite	Sudden Death	Morte súbita	サドンデス
Swing	Balanceo	Balancement	Schwung	Balanço	スイング
Swipe	Desliza	Glisse	Wischen	Deslize	スワイプ
Power-up	Potenciador	Bonus	Power-up	Power-up	パワーアップ
Pilot	Piloto	Pilote	Pilot	Piloto	パイロット
Practice	Práctica	Entraînement	Training	Treino	練習
Rapid Fire	Fuego rápido	Tir rapide	Schnellfeuer	Fogo rápido	速射
Round the Clock	Alrededor del reloj	Tour de l'horloge	Rund um die Uhr	Ao redor do relógio	ラウンド・ザ・クロック
Rush	Carrera	Rush	Ansturm	Correria	ラッシュ
Safe	Caja fuerte	Coffre	Tresor	Cofre	金庫
Lunch Rush	Hora del almuerzo	Coup de feu de midi	Mittagsansturm	Correria do almoço	ランチラッシュ
Ski Flying	Vuelo en esquís	Vol à ski	Skifliegen	Voo de esqui	スキーフライング
Stage Rally	Rally por etapas	Rallye par étapes	Etappenrallye	Rali por etapas	ステージラリー
Slopestyle	Slopestyle	Slopestyle	Slopestyle	Slopestyle	スロープスタイル
Gridshot	Gridshot	Gridshot	Gridshot	Gridshot	グリッドショット
Park Run	Recorrido del parque	Parcours du parc	Park-Lauf	Percurso do parque	パークラン
Go Fishing	Ir a pescar	Aller pêcher	Angeln gehen	Ir pescar	釣りに行く
Paddle Out	Remar mar adentro	Ramer vers le large	Hinauspaddeln	Remar para o mar	パドルアウト
Gold Rush	Fiebre del oro	Ruée vers l'or	Goldrausch	Corrida do ouro	ゴールドラッシュ
Race the Rival	Corre contra el rival	Affronte le rival	Gegen den Rivalen	Corra contra o rival	ライバルとレース
Run Out	Eliminar	Run out	Run-out	Run out	ランアウト
Midnight Oil	Aceite de medianoche	Huile de minuit	Mitternachtsöl	Óleo da meia-noite	ミッドナイトオイル
Spare Clinic	Clínica de semipleno	Clinique du spare	Spare-Klinik	Clínica de spare	スペアクリニック
Level #: First Pulse	Nivel #: Primer pulso	Niveau # : Première pulsation	Level #: Erster Puls	Nível #: Primeiro pulso	レベル #: 最初の脈動
Level #: Spike Street	Nivel #: Calle de los pinchos	Niveau # : Rue des piques	Level #: Stachelstraße	Nível #: Rua dos espinhos	レベル #: スパイクストリート
Level #: Upside	Nivel #: Al revés	Niveau # : Sens dessus dessous	Level #: Kopfüber	Nível #: De cabeça pra baixo	レベル #: アップサイド
Light: Midday	Luz: Mediodía	Lumière : Midi	Licht: Mittag	Luz: Meio-dia	照明: 正午
Lights: Classic	Luces: Clásicas	Lumières : Classiques	Lichter: Klassisch	Luzes: Clássicas	ライト: クラシック
Rivals: Pro	Rivales: Pro	Rivaux : Pro	Rivalen: Profi	Rivais: Pro	ライバル: プロ
Rivals: World Cup	Rivales: Copa del Mundo	Rivaux : Coupe du monde	Rivalen: Weltcup	Rivais: Copa do Mundo	ライバル: ワールドカップ
Ride: Skis	Montar: Esquís	Matériel : Skis	Fahren: Ski	Equipamento: Esquis	乗り物: スキー
Lake · Day	Lago · Día	Lac · Jour	See · Tag	Lago · Dia	湖 · 昼
Kick-off: Day	Inicio: Día	Coup d'envoi : Jour	Anpfiff: Tag	Início: Dia	キックオフ: 昼
Guess # of #	Intento # de #	Essai # sur #	Versuch # von #	Palpite # de #	#回目 / #回
Rack # of # · ball #	Rack # de # · bola #	Rack # sur # · bille #	Rack # von # · Kugel #	Rack # de # · bola #	ラック # / # · ボール #
Frame # · ball #	Turno # · bola #	Frame # · boule #	Frame # · Kugel #	Frame # · bola #	フレーム # · ボール #
Hole #/# · Par # · Stroke #	Hoyo #/# · Par # · Golpe #	Trou #/# · Par # · Coup #	Loch #/# · Par # · Schlag #	Buraco #/# · Par # · Tacada #	ホール #/# · パー # · 打数 #
Stage # · # left	Etapa # · # restantes	Étape # · # restantes	Etappe # · # übrig	Etapa # · # restantes	ステージ # · 残り#
Lap #/# · gate #/# · # km/h	Vuelta #/# · puerta #/# · # km/h	Tour #/# · porte #/# · # km/h	Runde #/# · Tor #/# · # km/h	Volta #/# · portão #/# · # km/h	ラップ #/# · ゲート #/# · # km/h
Streak # · next ×# · # m · ♥♥♥	Racha # · siguiente ×# · # m · ♥♥♥	Série # · suivant ×# · # m · ♥♥♥	Serie # · nächster ×# · # m · ♥♥♥	Sequência # · próximo ×# · # m · ♥♥♥	連続 # · 次 ×# · # m · ♥♥♥
Room # · loot #/# · ♥♥♥	Sala # · botín #/# · ♥♥♥	Salle # · butin #/# · ♥♥♥	Raum # · Beute #/# · ♥♥♥	Sala # · butim #/# · ♥♥♥	部屋 # · 戦利品 #/# · ♥♥♥
Safe # · # gates	Caja # · # puertas	Coffre # · # portes	Tresor # · # Tore	Cofre # · # portões	金庫 # · ゲート#個
Level # · # faults · #%	Nivel # · # faltas · #%	Niveau # · # fautes · #%	Level # · # Fehler · #%	Nível # · # faltas · #%	レベル # · フォールト# · #%
Dive #/# · # m · DD #	Salto #/# · # m · DD #	Plongeon #/# · # m · DD #	Sprung #/# · # m · DD #	Salto #/# · # m · DD #	ダイブ #/# · # m · DD #
Large hill · K# · # km/h	Trampolín grande · K# · # km/h	Grand tremplin · K# · # km/h	Großschanze · K# · # km/h	Trampolim grande · K# · # km/h	ラージヒル · K# · # km/h
Squad Drop · # squads of #	Squad Drop · # escuadrones de #	Squad Drop · # escouades de #	Squad Drop · # Squads zu #	Squad Drop · # esquadrões de #	Squad Drop · #スクワッド × #人
Squads of #	Escuadrones de #	Escouades de #	Squads zu #	Esquadrões de #	#人のスクワッド
Drop Zone · # players	Drop Zone · # jugadores	Drop Zone · # joueurs	Drop Zone · # Spieler	Drop Zone · # jogadores	Drop Zone · #人
Score = # per elimination + points for placement, +# for the win.	Puntos = # por eliminación + puntos por posición, +# por la victoria.	Score = # par élimination + points de classement, +# pour la victoire.	Punkte = # pro Ausschaltung + Platzierungspunkte, +# für den Sieg.	Pontos = # por eliminação + pontos por colocação, +# pela vitória.	スコア = 撃破ごとに# + 順位ポイント、勝利で+#。
Earn coins on the slope, from your score and from missions.	Gana monedas en la pista, con tu puntuación y con las misiones.	Gagne des pièces sur la piste, avec ton score et les missions.	Verdiene Münzen auf der Piste, durch Punkte und Missionen.	Ganhe moedas na pista, com sua pontuação e missões.	ゲレンデでスコアとミッションからコインを稼ごう。
Guess the secret five-letter word in six tries. After each guess the tiles change colour:	Adivina la palabra secreta de cinco letras en seis intentos. Tras cada intento las fichas cambian de color:	Devine le mot secret de cinq lettres en six essais. Après chaque essai, les tuiles changent de couleur :	Errate das geheime Wort mit fünf Buchstaben in sechs Versuchen. Nach jedem Versuch ändern die Kacheln ihre Farbe:	Adivinhe a palavra secreta de cinco letras em seis tentativas. Depois de cada palpite, as peças mudam de cor:	6回以内に5文字の秘密の単語を当てよう。予想ごとにタイルの色が変わります:
Fewer moves and less time score higher. The daily puzzle is the same for everyone.	Menos movimientos y menos tiempo dan más puntos. El puzle diario es igual para todos.	Moins de coups et moins de temps rapportent plus de points. Le puzzle du jour est le même pour tous.	Weniger Züge und weniger Zeit bringen mehr Punkte. Das Tagesrätsel ist für alle gleich.	Menos movimentos e menos tempo dão mais pontos. O quebra-cabeça diário é igual para todos.	手数と時間が少ないほど高得点。デイリーパズルは全員同じです。
Same rooftops for everyone today	Hoy los mismos tejados para todos	Aujourd'hui, les mêmes toits pour tout le monde	Heute dieselben Dächer für alle	Hoje os mesmos telhados para todos	今日は全員同じ屋根
same street for everyone today	hoy la misma calle para todos	aujourd'hui la même rue pour tout le monde	heute dieselbe Straße für alle	hoje a mesma rua para todos	今日は全員同じストリート
one word a day, same for everyone	una palabra al día, igual para todos	un mot par jour, le même pour tous	ein Wort pro Tag, für alle gleich	uma palavra por dia, igual para todos	1日1単語、全員同じ
random words, as many as you like	palabras al azar, todas las que quieras	mots au hasard, autant que tu veux	zufällige Wörter, so viele du willst	palavras aleatórias, quantas quiser	ランダムな単語、好きなだけ
90 seconds: solve as many as you can	90 segundos: resuelve todas las que puedas	90 secondes : résous-en autant que possible	90 Sekunden: löse so viele du kannst	90 segundos: resolva quantas puder	90秒: できるだけ多く解こう
Blitz	Blitz	Blitz	Blitz	Blitz	ブリッツ
three boards, endless street	tres tablas, calle sin fin	trois planches, rue sans fin	drei Boards, endlose Straße	três shapes, rua sem fim	3つのボード、エンドレスストリート
bails only cost your combo	las caídas solo cuestan tu combo	les chutes ne font perdre que ton combo	Stürze kosten nur deine Kombo	quedas só custam seu combo	転んでもコンボが途切れるだけ
2-Minute Jam	Jam de 2 minutos	Jam de 2 minutes	2-Minuten-Jam	Jam de 2 minutos	2分ジャム
Two players pass	Dos jugadores se turnan	Deux joueurs se passent l'appareil	Zwei Spieler wechseln sich ab	Dois jogadores se revezam	2人で交代
vs Computer: Beginner	Contra el ordenador: Principiante	Contre l'ordinateur : Débutant	Gegen den Computer: Anfänger	Contra o computador: Iniciante	CPU戦: 初心者
vs Computer: Club	Contra el ordenador: Club	Contre l'ordinateur : Club	Gegen den Computer: Verein	Contra o computador: Clube	CPU戦: クラブ
vs Computer: Master	Contra el ordenador: Maestro	Contre l'ordinateur : Maître	Gegen den Computer: Meister	Contra o computador: Mestre	CPU戦: マスター
makes mistakes · good for learning	comete errores · bueno para aprender	fait des erreurs · idéal pour apprendre	macht Fehler · gut zum Lernen	comete erros · bom para aprender	ミスをする · 学習向き
thinks two moves ahead	piensa dos jugadas por delante	réfléchit deux coups à l'avance	denkt zwei Züge voraus	pensa duas jogadas à frente	2手先を読む
thinks hard · beat it for big coins	piensa a fondo · vénclo y gana muchas monedas	réfléchit à fond · bats-le pour beaucoup de pièces	denkt gründlich · schlag ihn für viele Münzen	pensa muito · vença para ganhar muitas moedas	じっくり考える · 勝てば大量のコイン
Language	Idioma	Langue	Sprache	Idioma	言語
Sound	Sonido	Son	Ton	Som	サウンド
Volume (sound and music)	Volumen (sonido y música)	Volume (sons et musique)	Lautstärke (Ton und Musik)	Volume (som e música)	音量 (効果音とBGM)
Mute everything	Silenciar todo	Tout couper	Alles stummschalten	Silenciar tudo	すべてミュート
Graphics quality	Calidad gráfica	Qualité graphique	Grafikqualität	Qualidade gráfica	グラフィック品質
Game default	Predeterminado del juego	Par défaut du jeu	Spielstandard	Padrão do jogo	ゲームの標準
Low (faster)	Baja (más rápido)	Faible (plus rapide)	Niedrig (schneller)	Baixa (mais rápido)	低 (高速)
Takes effect the next time you open a game.	Se aplica la próxima vez que abras un juego.	Pris en compte à la prochaine ouverture d'un jeu.	Gilt beim nächsten Öffnen eines Spiels.	Vale na próxima vez que você abrir um jogo.	次にゲームを開いたときから反映されます。
My character	Mi personaje	Mon personnage	Mein Charakter	Meu personagem	マイキャラクター
Show my character in games	Mostrar mi personaje en los juegos	Afficher mon personnage dans les jeux	Meinen Charakter in Spielen zeigen	Mostrar meu personagem nos jogos	ゲーム内にマイキャラを表示
Show the little character in the corner	Mostrar el personaje pequeño en la esquina	Afficher le petit personnage dans le coin	Den kleinen Charakter in der Ecke zeigen	Mostrar o personagem pequeno no canto	隅の小さなキャラクターを表示
Accessibility	Accesibilidad	Accessibilité	Barrierefreiheit	Acessibilidade	アクセシビリティ
Reduce motion	Reducir movimiento	Réduire les animations	Bewegung reduzieren	Reduzir movimento	動きを減らす
Bigger text	Texto más grande	Texte plus grand	Größerer Text	Texto maior	文字を大きく
High contrast	Alto contraste	Contraste élevé	Hoher Kontrast	Alto contraste	ハイコントラスト
Controls	Controles	Commandes	Steuerung	Controles	操作
Left-handed touch controls	Controles táctiles para zurdos	Commandes tactiles pour gaucher	Touch-Steuerung für Linkshänder	Controles de toque para canhotos	左利き用タッチ操作
Bigger touch buttons	Botones táctiles más grandes	Boutons tactiles plus grands	Größere Touch-Tasten	Botões de toque maiores	タッチボタンを大きく
Touch buttons only show when you play on a phone or tablet.	Los botones táctiles solo aparecen en móvil o tableta.	Les boutons tactiles n'apparaissent que sur téléphone ou tablette.	Touch-Tasten erscheinen nur auf Handy oder Tablet.	Os botões de toque só aparecem em celular ou tablet.	タッチボタンはスマホやタブレットで遊ぶときだけ表示されます。
Player	Jugador	Joueur	Spieler	Jogador	プレイヤー
Player name	Nombre de jugador	Nom du joueur	Spielername	Nome do jogador	プレイヤー名
Show FPS counter	Mostrar contador de FPS	Afficher le compteur de FPS	FPS-Anzeige zeigen	Mostrar contador de FPS	FPSカウンターを表示
Backup my saves	Copia de seguridad	Sauvegarder mes données	Meine Spielstände sichern	Backup dos meus saves	セーブのバックアップ
⬇ Download backup	⬇ Descargar copia	⬇ Télécharger la sauvegarde	⬇ Backup herunterladen	⬇ Baixar backup	⬇ バックアップをダウンロード
⬆ Restore backup	⬆ Restaurar copia	⬆ Restaurer la sauvegarde	⬆ Backup wiederherstellen	⬆ Restaurar backup	⬆ バックアップを復元
A backup holds your coins, skins, records and settings, so you can move them to another device.	Una copia guarda tus monedas, skins, récords y ajustes, para llevarlos a otro dispositivo.	Une sauvegarde contient tes pièces, skins, records et réglages, pour les transférer sur un autre appareil.	Ein Backup enthält deine Münzen, Skins, Rekorde und Einstellungen, damit du sie auf ein anderes Gerät mitnehmen kannst.	Um backup guarda suas moedas, skins, recordes e configurações, para levar a outro dispositivo.	バックアップにはコイン、スキン、記録、設定が含まれ、別の端末に移せます。
Reset	Restablecer	Réinitialiser	Zurücksetzen	Redefinir	リセット
Reset these settings	Restablecer estos ajustes	Réinitialiser ces réglages	Diese Einstellungen zurücksetzen	Redefinir estas configurações	この設定をリセット
Erase this game's save	Borrar el guardado de este juego	Effacer la sauvegarde de ce jeu	Spielstand dieses Spiels löschen	Apagar o save deste jogo	このゲームのセーブを消去
Erase ALL game progress	Borrar TODO el progreso	Effacer TOUTE la progression	GESAMTEN Fortschritt löschen	Apagar TODO o progresso	すべての進行状況を消去
no game saves yet	aún no hay guardados	aucune sauvegarde pour l'instant	noch keine Spielstände	ainda não há saves	セーブはまだありません
Platform colour	Color de la plataforma	Couleur de la plateforme	Plattformfarbe	Cor da plataforma	台座の色
Expert	Experto	Expert	Experte	Especialista	エキスパート
Marathon	Maratón	Marathon	Marathon	Maratona	マラソン
160 BPM, 28 bars, tight gaps	160 BPM, 28 compases, huecos justos	160 BPM, 28 mesures, écarts serrés	160 BPM, 28 Takte, enge Abstände	160 BPM, 28 compassos, intervalos curtos	160 BPM、28小節、狭い間隔
132 BPM, 48 bars, a long haul	132 BPM, 48 compases, un largo recorrido	132 BPM, 48 mesures, un long parcours	132 BPM, 48 Takte, eine lange Strecke	132 BPM, 48 compassos, um longo percurso	132 BPM、48小節、長丁場
Pure white	Blanco puro	Blanc pur	Reinweiß	Branco puro	純白
White, black eyes and lips	Blanco, ojos y labios negros	Blanc, yeux et lèvres noirs	Weiß, schwarze Augen und Lippen	Branco, olhos e lábios pretos	白、黒い目と唇
Coins from nuking	Monedas por bombardear	Pièces gagnées en bombardant	Münzen fürs Atomschlagen	Moedas por bombardear	核攻撃で得たコイン
Skin: Shop	Skin: Tienda	Skin : Boutique	Skin: Shop	Skin: Loja	スキン：ショップ
Skin: Game	Skin: Juego	Skin : Jeu	Skin: Spiel	Skin: Jogo	スキン：ゲーム
Using this game's own skin	Usando el skin propio del juego	Skin propre au jeu activé	Eigener Skin des Spiels aktiv	Usando o skin do próprio jogo	このゲームのスキンを使用中
Using your Shop character	Usando tu personaje de la tienda	Personnage de la boutique activé	Shop-Figur aktiv	Usando seu personagem da loja	ショップのキャラを使用中
Set score	Fijar puntuación	Définir le score	Punktzahl setzen	Definir pontuação	スコアを設定
Set my score	Fijar mi puntuación	Définir mon score	Meine Punktzahl setzen	Definir minha pontuação	スコアを設定
Set	Fijar	Définir	Setzen	Definir	設定
Close	Cerrar	Fermer	Schließen	Fechar	閉じる
🧍 Skin: your Shop character  ·  tap for the game's own	🧍 Skin: tu personaje de la tienda  ·  toca para el del juego	🧍 Skin : votre personnage boutique  ·  touchez pour celui du jeu	🧍 Skin: deine Shop-Figur  ·  tippen für den des Spiels	🧍 Skin: seu personagem da loja  ·  toque para o do jogo	🧍 スキン：ショップのキャラ  ·  タップでゲームのスキンに
🎮 Skin: this game's own  ·  tap for your Shop skin	🎮 Skin: el del juego  ·  toca para tu skin de la tienda	🎮 Skin : celui du jeu  ·  touchez pour votre skin boutique	🎮 Skin: der des Spiels  ·  tippen für deine Shop-Skin	🎮 Skin: o do jogo  ·  toque para seu skin da loja	🎮 スキン：ゲームのスキン  ·  タップでショップのスキンに`;
var IDX={es:1,fr:2,de:3,pt:4,ja:5},D={};
var NUM=/\d+(?:[.,]\d+)*/g;
function nk(s){var nums=[];var k=s.replace(/\s+/g,' ').trim().replace(NUM,function(m){nums.push(m);return '#'});return{k:k,n:nums}}
RAW.split('\n').forEach(function(r){if(!r)return;var c=r.split('\t');if(c.length<6)return;var k=nk(c[0]).k;if(!D[k])D[k]=c;});
var cache={};
function fill(t,nums){var i=0;return t.replace(/#/g,function(){return i<nums.length?nums[i++]:'#'})}
function tr(s){
  if(lang==='en'||typeof s!=='string'||!s||s.length>400)return s;
  var c=cache[s];if(c!==undefined)return c;
  var out=s,x=nk(s),row=D[x.k],ix=IDX[lang];
  if(row)out=fill(row[ix],x.n);
  else{
    var m=/^([^\p{L}\p{N}#]*)([\s\S]*?)([^\p{L}\p{N}#]*)$/u.exec(x.k);
    if(m&&m[2]&&D[m[2]]&&(m[1]||m[3]))out=fill(m[1]+D[m[2]][ix]+m[3],x.n);
  }
  if(out!==s){var lead=/^\s*/.exec(s)[0],trail=/\s*$/.exec(s)[0];out=lead+out.trim()+trail}
  if(Object.keys(cache).length<4000)cache[s]=out;
  return out;
}
window.__ezI18n={lang:lang,langs:LANGS,t:tr,set:function(l){try{localStorage.setItem(KEY,l)}catch(e){}location.reload()},coverage:function(){return Object.keys(D).length}};
if(lang==='en')return;
document.documentElement.setAttribute('lang',lang);
var ATT=['placeholder','title','aria-label','alt'];
var origT=new WeakMap(),outT=new WeakMap();
function skip(n){for(var e=n.parentNode;e&&e.nodeType===1;e=e.parentNode){var g=e.tagName;if(g==='SCRIPT'||g==='STYLE'||g==='TEXTAREA'||g==='NOSCRIPT'||g==='CODE')return true;if(e.hasAttribute&&e.hasAttribute('data-noi18n'))return true;var id=e.id||'';if(/cheat|console/i.test(id))return true}return false}
function doText(n){
  var v=n.nodeValue;if(!v||!v.trim())return;
  if(outT.get(n)===v)return;
  if(skip(n))return;
  origT.set(n,v);var t=tr(v);if(t!==v){outT.set(n,t);n.nodeValue=t}
}
function doEl(e){
  if(e.nodeType!==1)return;
  if(e.hasAttribute('data-noi18n'))return;
  for(var i=0;i<ATT.length;i++){var a=ATT[i];if(e.hasAttribute(a)){var v=e.getAttribute(a),t=tr(v);if(t!==v)e.setAttribute(a,t)}}
  if(e.tagName==='INPUT'&&(e.type==='button'||e.type==='submit')&&e.value){var tv=tr(e.value);if(tv!==e.value)e.value=tv}
}
function walk(root){
  if(!root)return;
  if(root.nodeType===3){doText(root);return}
  if(root.nodeType!==1&&root.nodeType!==9&&root.nodeType!==11)return;
  if(root.nodeType===1){var g=root.tagName;if(g==='SCRIPT'||g==='STYLE')return;doEl(root)}
  var w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,null),n;
  while((n=w.nextNode())){if(n.nodeType===3)doText(n);else if(n.tagName!=='SCRIPT'&&n.tagName!=='STYLE')doEl(n)}
}
function title(){var t=document.title,x=tr(t);if(x!==t)document.title=x}
var pend=false,q=[];
var mo=new MutationObserver(function(ms){
  for(var i=0;i<ms.length;i++){var m=ms[i];
    if(m.type==='characterData')q.push(m.target);
    else if(m.type==='attributes')q.push(m.target);
    else for(var j=0;j<m.addedNodes.length;j++)q.push(m.addedNodes[j]);}
  if(!pend){pend=true;requestAnimationFrame(flush)}
});
function flush(){pend=false;var a=q;q=[];mo.disconnect();try{for(var i=0;i<a.length;i++){var n=a[i];if(n.nodeType===3){if(n.isConnected)doText(n)}else if(n.isConnected)walk(n)}title()}finally{start()}}
function start(){mo.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATT})}
function boot(){walk(document.body||document.documentElement);title();start()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
// canvas text
try{var P=CanvasRenderingContext2D.prototype;['fillText','strokeText','measureText'].forEach(function(f){var o=P[f];P[f]=function(t){if(typeof t==='string')arguments[0]=tr(t);return o.apply(this,arguments)}})}catch(e){}
})();
