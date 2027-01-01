from pathlib import Path
# Reuse the camera and lighting setup of the close-up series.
setup=Path(__file__).with_name('preview.py').read_text().split('for pose,frame_number in poses.items():')[0]
exec(compile(setup,'preview-setup','exec'))
for pose,number in poses.items():
    scene.frame_set(number);bpy.context.view_layer.update()
    for side in ['L','R']:
        frame=author['handFrames'][side];B=np.array(frame['basisColumns']).T
        center=np.array(frame['wrist'])+B@np.array([-.004,.025,-.005])
        for label,axis in [('front',np.array([0.,0.,1.])),('three-quarter',(B[:,0]-B[:,2])/math.sqrt(2))]:
            camera.location=conv(center+axis*.32);direction=conv(center)-camera.location
            up=conv(B[:,1]);right=direction.normalized().cross(up).normalized();up=right.cross(direction).normalized()
            camera.rotation_euler=Matrix((right,up,-direction.normalized())).transposed().to_euler()
            scene.render.filepath=str(STAGE/f'evidence/pose-{pose}-{side}-{label}.png');bpy.ops.render.render(write_still=True)
print('ADDITIONAL VIEWS DONE')
