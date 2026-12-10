(() => {
 const cfg=window.POLL_CONFIG||{}, msg=document.getElementById("admin-message"), login=document.getElementById("login-panel"), editor=document.getElementById("editor-panel");
 if(!cfg.url||!cfg.publishableKey){msg.textContent="Le tableau de bord attend la configuration de la base de données.";return}
 const db=window.supabase.createClient(cfg.url,cfg.publishableKey);
 const rows=document.getElementById("option-editor");
 const row=()=>{const d=document.createElement("div");d.className="option-edit";d.innerHTML='<label>Nom du film<input class="movie-name" maxlength="100" required></label><label>Affiche<input class="movie-file" type="file" accept="image/*" required></label><label>Format<select class="movie-ratio"><option>1:1</option><option>9:16</option></select></label><button type="button" class="remove-option" aria-label="Supprimer ce film">Retirer</button>';d.querySelector(".remove-option").onclick=()=>{if(rows.children.length>2)d.remove();else msg.textContent="Ajoute au moins deux films au sondage.";};rows.append(d)};
 row();row();document.getElementById("add-option").onclick=()=>row();
 async function session(){const {data:{session}}=await db.auth.getSession();login.hidden=!!session;editor.hidden=!session}
 db.auth.onAuthStateChange(()=>session());session();
 document.getElementById("login-form").onsubmit=async e=>{e.preventDefault();msg.textContent="Connexion…";const {error}=await db.auth.signInWithPassword({email:document.getElementById("admin-email").value,password:document.getElementById("admin-password").value});msg.textContent=error?"Connexion refusée. Vérifie ton compte administrateur.":""};
 document.getElementById("logout").onclick=()=>db.auth.signOut();
 document.getElementById("poll-form").onsubmit=async e=>{
  e.preventDefault();const inputs=[...rows.querySelectorAll(".option-edit")];if(inputs.length<2){msg.textContent="Il faut proposer au moins deux films.";return}
  msg.textContent="Création du sondage…";const {data:poll,error}=await db.from("polls").insert({question:document.getElementById("question").value,status:"draft"}).select("id").single();if(error){msg.textContent="Création impossible. Vérifie les droits du compte admin.";return}
  for(const el of inputs){const file=el.querySelector(".movie-file").files[0],title=el.querySelector(".movie-name").value.trim();if(!file)continue;
   const path=poll.id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
   const up=await db.storage.from("movie-posters").upload(path,file,{upsert:false,contentType:file.type});if(up.error){msg.textContent="Échec du téléversement d'une affiche.";return}
   const {data:{publicUrl}}=db.storage.from("movie-posters").getPublicUrl(path);
   const add=await db.from("poll_options").insert({poll_id:poll.id,title,image_url:publicUrl,aspect_ratio:el.querySelector(".movie-ratio").value});if(add.error){msg.textContent="Impossible d'enregistrer un film.";return}
  }
  const pub=await db.from("polls").update({status:"published"}).eq("id",poll.id);if(pub.error){msg.textContent="Films enregistrés, mais la publication a échoué.";return}
  msg.textContent="Sondage publié !";e.target.reset();rows.innerHTML="";row();row();
 };
})();
