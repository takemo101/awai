// スパイク C の台本（約 2〜3 分・4 つの結末）。
// タグ：who（narrator・inner・radio・stranger・choice。必須）／gap（直前の間 ms）／pos（定位の角度。負が左）／
//       sig（無線の電波 0〜1）／choice は「選択肢の声」（選択肢の直前に、選択肢と同じ数だけ、順に。先頭が左・末尾が右）／amb（環境音 cave・water・wind・hall）／sfx（効果音 rumble・splash・steps）／end（結末の id）
VAR contact = true
VAR route = "none"

-> wake

=== wake ===
暗闇。耳鳴りの向こうで、水の滴る音がする。 # who:narrator # amb:cave
……生きてる。まだ、動ける。 # who:inner # gap:900
崩れた天井の石が、足もとで、かすかに鳴った。 # who:narrator # sfx:rumble
ザッ……こちらハル。聞こえますか。聞こえたら、応答してください。 # who:radio # sig:0.7 # gap:700
声を出せば、届く。……何て、答える。 # who:inner
聞こえる。 # who:choice # pos:-60 # gap:700
応答して。 # who:choice # pos:60
* [聞こえる]
    聞こえる。……ハル、聞こえてる。 # who:inner
    ああ、よかった。声が震えてますよ。落ち着いて、ゆっくり。 # who:radio # sig:0.7
* [応答して]
    応答して。お願い、誰か、応答して。 # who:inner
    聞こえてますよ。大丈夫、私はここにいます。 # who:radio # sig:0.6 # gap:600
- -> fork

=== fork ===
目の前に、道が二つ。左からは水の音、右からは風が抜けてくる。 # who:narrator # amb:wind
どちらも、暗い。どちらも、静かすぎる。 # who:narrator
どっちだ。……考えても、答えは、足もとには落ちていない。 # who:inner # gap:800
水路へ。 # who:choice # pos:-60 # gap:700
回廊へ。 # who:choice # pos:60
* [水路へ] -> water
* [回廊へ] -> gallery

=== water ===
~ route = "water"
冷たい水が、膝まで来る。流れは、思ったより速い。 # who:narrator # amb:water # sfx:splash
怖がるな。数えろ。一歩、二歩、三歩。 # who:inner
ザ……ザザ……そちら、は……きこ…… # who:radio # sig:0.15 # gap:500
~ contact = false
無線は、水の音に呑まれて、消えた。 # who:narrator # gap:900
-> hall

=== gallery ===
~ route = "gallery"
石の回廊。足音が、ずっと先まで、返っていく。 # who:narrator # amb:wind # sfx:steps
……誰か、いるの？ # who:stranger # pos:-50 # gap:900
一人じゃない。……いや、本当に、人なのか。 # who:inner
こちらハル。今、何か聞こえました。そこに誰かいますか。 # who:radio # sig:0.6
-> hall

=== hall ===
たどり着いたのは、響く部屋。天井は、闇に溶けている。 # who:narrator # amb:hall
{ contact:
    ハルの声が、まだ、細い糸のようにつながっている。 # who:narrator
    出口は、北東の端です。あと少し、頑張って。 # who:radio # sig:0.55
- else:
    誰もいない。頼れるのは、自分の耳だけだ。 # who:inner # gap:700
}
どうする。 # who:inner # gap:700
呼ぶ。 # who:choice # pos:-60 # gap:600
黙る。 # who:choice # pos:60
* [呼ぶ] -> call
* [黙る] -> silent

=== call ===
思い切って、声を張り上げた。声は、天井に当たって、何度も返ってきた。 # who:narrator
{ route == "gallery":
    ここ。……ここよ。手を、伸ばして。 # who:stranger # pos:-50 # gap:800
    見つけた。二人とも、そこを動かないで。すぐに、道を示します。 # who:radio # sig:0.6
    暗闇の向こうに、細い光が見えた。二人は、並んで、外へ歩き出した。 # who:narrator # end:together
    -> END
- else:
    返事は、ない。声は、闇に呑まれていく。 # who:inner # gap:900
    ……そこ、ですね。……かすかに、聞こえ、ます。 # who:radio # sig:0.2
    細い光を頼りに、たったひとりで、外へ出た。 # who:narrator # end:thread
    -> END
}

=== silent ===
息を殺した。自分の鼓動だけが、部屋に響いている。 # who:narrator
{ route == "gallery":
    ……行って、しまうのね。 # who:stranger # pos:60 # gap:900
    静かに、静かに歩いて、ハルの声を頼りに、外へ出た。 # who:narrator # end:alone
    -> END
- else:
    戻れない。もう、誰にも、届かない。 # who:inner # gap:800
    滴る水の音だけが、いつまでも、続いていた。 # who:narrator # end:lost
    -> END
}
